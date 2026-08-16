import "server-only";

import { writeAuditLog } from "@/lib/audit/audit";
import { prisma } from "@/lib/db/prisma";
import { supersedePatch } from "@/lib/effective";
import type {
  PriceChangeInput,
  ProductDetailsInput,
  ProductInput,
} from "@/validations/product";

/**
 * Catalogue writes.
 *
 * The rule this module exists to enforce: **a price is never edited.** Changing
 * one closes the current `ProductPrice` row on the day the new one starts and
 * inserts a new row, inside one transaction with an audit record. A quote from
 * last month can then still be explained, and existing orders — which snapshot
 * what they charged — are untouched either way (PROJECT_SPEC.md §6).
 */

export class ProductNotFoundError extends Error {
  readonly productId: string;

  constructor(productId: string) {
    super(`No product with id ${productId}.`);
    this.name = "ProductNotFoundError";
    this.productId = productId;
  }
}

function toProductColumns(input: ProductDetailsInput) {
  return {
    sku: input.sku,
    name: input.name,
    description: input.description ?? null,
    categoryId: input.categoryId ?? null,
    productType: input.productType,
    pricingType: input.pricingType,
    taxCategory: input.taxCategory,
    dimensionUnit: input.dimensionUnit ?? null,
    priceUnit: input.priceUnit ?? null,
    minimumCharge: input.minimumCharge ?? null,
    trackInventory: input.trackInventory,
    isActive: input.isActive,
  };
}

export async function createProduct(
  input: ProductInput,
  userId: string,
  at: Date = new Date(),
): Promise<{ id: string; sku: string }> {
  // The opening price starts today, so a quote dated today resolves it.
  const effectiveFrom = new Date(
    `${at.toISOString().slice(0, 10)}T00:00:00.000Z`,
  );

  return prisma.$transaction(async (tx) => {
    const created = await tx.product.create({
      data: {
        ...toProductColumns(input),
        createdById: userId,
        prices: {
          create: {
            price: input.price,
            cost: input.cost ?? null,
            effectiveFrom,
            reason: "Opening price",
            changedById: userId,
          },
        },
      },
      select: {
        id: true,
        sku: true,
        name: true,
        productType: true,
        pricingType: true,
        taxCategory: true,
        isActive: true,
        prices: { select: { price: true, cost: true, effectiveFrom: true } },
      },
    });

    await writeAuditLog(tx, {
      action: "PRODUCT_CREATED",
      entityType: "Product",
      entityId: created.id,
      userId,
      newValues: created,
    });

    return { id: created.id, sku: created.sku };
  });
}

/**
 * Updates a product's details.
 *
 * Deliberately cannot touch the price: the input type has no price field, so
 * "edit product" and "change price" cannot be confused at a call site.
 */
export async function updateProduct(
  id: string,
  input: ProductDetailsInput,
  userId: string,
): Promise<void> {
  await prisma.$transaction(async (tx) => {
    const existing = await tx.product.findUnique({
      where: { id },
      select: {
        id: true,
        sku: true,
        name: true,
        categoryId: true,
        productType: true,
        pricingType: true,
        taxCategory: true,
        dimensionUnit: true,
        priceUnit: true,
        minimumCharge: true,
        trackInventory: true,
        isActive: true,
      },
    });

    if (existing === null) {
      throw new ProductNotFoundError(id);
    }

    const updated = await tx.product.update({
      where: { id },
      data: toProductColumns(input),
      select: {
        id: true,
        sku: true,
        name: true,
        categoryId: true,
        productType: true,
        pricingType: true,
        taxCategory: true,
        dimensionUnit: true,
        priceUnit: true,
        minimumCharge: true,
        trackInventory: true,
        isActive: true,
      },
    });

    await writeAuditLog(tx, {
      action: "PRODUCT_UPDATED",
      entityType: "Product",
      entityId: id,
      userId,
      oldValues: existing,
      newValues: updated,
    });
  });
}

/**
 * Changes a product's price from a date.
 *
 * Audited as PRICE_CHANGED, which CLAUDE.md lists as a must-audit event.
 */
export async function changeProductPrice(
  productId: string,
  input: PriceChangeInput,
  userId: string,
): Promise<{ id: string }> {
  return prisma.$transaction(async (tx) => {
    const product = await tx.product.findUnique({
      where: { id: productId },
      select: { id: true, sku: true, name: true },
    });

    if (product === null) {
      throw new ProductNotFoundError(productId);
    }

    const existing = await tx.productPrice.findMany({
      where: { productId },
      orderBy: { effectiveFrom: "asc" },
      select: {
        id: true,
        price: true,
        cost: true,
        effectiveFrom: true,
        effectiveTo: true,
      },
    });

    // Closes the open-ended price, and refuses if the new one would start at or
    // before it — that would leave two prices covering the same day.
    const patch = supersedePatch(existing, input.effectiveFrom);

    if (patch !== null) {
      await tx.productPrice.update({
        where: { id: patch.record.id },
        data: { effectiveTo: patch.effectiveTo },
      });
    }

    const created = await tx.productPrice.create({
      data: {
        productId,
        price: input.price,
        cost: input.cost ?? null,
        effectiveFrom: input.effectiveFrom,
        effectiveTo: null,
        reason: input.reason ?? null,
        changedById: userId,
      },
      select: {
        id: true,
        price: true,
        cost: true,
        effectiveFrom: true,
        reason: true,
      },
    });

    await writeAuditLog(tx, {
      action: "PRICE_CHANGED",
      entityType: "Product",
      entityId: productId,
      userId,
      oldValues: patch === null ? undefined : patch.record,
      newValues: { sku: product.sku, ...created },
    });

    return { id: created.id };
  });
}

/**
 * Activates or deactivates a product.
 *
 * Products are not deleted: orders and invoices will reference them, and an
 * inactive product simply stops appearing in POS.
 */
export async function setProductActive(
  id: string,
  isActive: boolean,
  userId: string,
): Promise<void> {
  await prisma.$transaction(async (tx) => {
    const existing = await tx.product.findUnique({
      where: { id },
      select: { id: true, sku: true, isActive: true },
    });

    if (existing === null) {
      throw new ProductNotFoundError(id);
    }

    if (existing.isActive === isActive) {
      return;
    }

    const updated = await tx.product.update({
      where: { id },
      data: { isActive },
      select: { id: true, sku: true, isActive: true },
    });

    await writeAuditLog(tx, {
      action: "PRODUCT_UPDATED",
      entityType: "Product",
      entityId: id,
      userId,
      oldValues: existing,
      newValues: updated,
    });
  });
}
