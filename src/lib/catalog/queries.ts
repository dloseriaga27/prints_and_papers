import "server-only";

import type { Prisma } from "@/generated/prisma/client";
import { prisma } from "@/lib/db/prisma";
import { manilaDate } from "@/lib/tax/periods";

import type { ProductListParams } from "./list-params";

/**
 * Catalogue reads.
 *
 * A product's price is not a column — it is the `ProductPrice` row in force on
 * a date. Every read that needs a price therefore selects that row explicitly,
 * which is what keeps a past quote reproducible.
 */

/** The price row in force on a date. `effectiveTo` is exclusive. */
function currentPriceFilter(on: Date): Prisma.ProductPriceWhereInput {
  return {
    effectiveFrom: { lte: on },
    OR: [{ effectiveTo: null }, { effectiveTo: { gt: on } }],
  };
}

const PRICE_SELECT = {
  id: true,
  price: true,
  cost: true,
  effectiveFrom: true,
  effectiveTo: true,
} satisfies Prisma.ProductPriceSelect;

const LIST_SELECT = {
  id: true,
  sku: true,
  name: true,
  productType: true,
  pricingType: true,
  taxCategory: true,
  dimensionUnit: true,
  priceUnit: true,
  minimumCharge: true,
  trackInventory: true,
  isActive: true,
  createdAt: true,
  category: { select: { id: true, name: true } },
} satisfies Prisma.ProductSelect;

export type ProductListItem = Prisma.ProductGetPayload<{
  select: typeof LIST_SELECT;
}> & {
  price: Prisma.ProductPriceGetPayload<{ select: typeof PRICE_SELECT }> | null;
};

function buildWhere(params: ProductListParams): Prisma.ProductWhereInput {
  const where: Prisma.ProductWhereInput = {};

  if (params.active !== null) {
    where.isActive = params.active;
  }

  if (params.productType !== null) {
    where.productType = params.productType;
  }

  if (params.categoryId !== null) {
    where.categoryId = params.categoryId;
  }

  if (params.search !== "") {
    const contains = { contains: params.search, mode: "insensitive" } as const;

    where.OR = [
      { sku: contains },
      { name: contains },
      { description: contains },
      { category: { name: contains } },
    ];
  }

  return where;
}

function buildOrderBy(
  params: ProductListParams,
): Prisma.ProductOrderByWithRelationInput[] {
  switch (params.sort) {
    case "sku":
      return [{ sku: params.direction }];
    case "type":
      return [{ productType: params.direction }, { name: "asc" }];
    case "createdAt":
      return [{ createdAt: params.direction }];
    case "price":
      // Price lives on a related row, so it cannot be ordered in SQL without a
      // join Prisma will not express here. Ordering falls back to name and the
      // caller sorts the page in memory — correct for a page-sized slice, and
      // honest about it rather than silently ignoring the request.
      return [{ name: "asc" }];
    case "name":
    default:
      return [{ name: params.direction }];
  }
}

export async function listProducts(
  params: ProductListParams,
  at: Date = new Date(),
): Promise<{ products: ProductListItem[]; total: number }> {
  const where = buildWhere(params);
  const on = manilaDate(at);

  const [rows, total] = await prisma.$transaction([
    prisma.product.findMany({
      where,
      select: {
        ...LIST_SELECT,
        prices: {
          where: currentPriceFilter(on),
          select: PRICE_SELECT,
          take: 1,
        },
      },
      orderBy: buildOrderBy(params),
      skip: (params.page - 1) * params.pageSize,
      take: params.pageSize,
    }),
    prisma.product.count({ where }),
  ]);

  const products: ProductListItem[] = rows.map(({ prices, ...product }) => ({
    ...product,
    price: prices[0] ?? null,
  }));

  if (params.sort === "price") {
    products.sort((a, b) => {
      // Products without a price sort last, whichever direction is asked for —
      // they are a data problem, not a cheap option.
      if (a.price === null) {
        return b.price === null ? 0 : 1;
      }

      if (b.price === null) {
        return -1;
      }

      const comparison = a.price.price.comparedTo(b.price.price);

      return params.direction === "asc" ? comparison : -comparison;
    });
  }

  return { products, total };
}

export async function getProduct(id: string, at: Date = new Date()) {
  const product = await prisma.product.findUnique({
    where: { id },
    include: {
      category: { select: { id: true, name: true } },
      createdBy: { select: { name: true } },
      prices: {
        orderBy: { effectiveFrom: "desc" },
        include: { changedBy: { select: { name: true } } },
      },
    },
  });

  if (product === null) {
    return null;
  }

  const on = manilaDate(at);
  const current =
    product.prices.find(
      (price) =>
        price.effectiveFrom.getTime() <= on.getTime() &&
        (price.effectiveTo === null ||
          price.effectiveTo.getTime() > on.getTime()),
    ) ?? null;

  return { ...product, currentPrice: current };
}

/** The price in force for a product on a date. Used by quoting and POS. */
export async function getProductPriceAt(productId: string, at: Date) {
  return prisma.productPrice.findFirst({
    where: { productId, ...currentPriceFilter(manilaDate(at)) },
    orderBy: { effectiveFrom: "desc" },
  });
}

/**
 * Sellable products for a picker, with the price in force on `at`.
 *
 * The price is included only so the form can show what a line will cost before
 * it is submitted. It is never sent back: the server re-loads it when the order
 * is priced, so a stale or tampered figure changes nothing.
 */
export async function listSellableProducts(at: Date = new Date()) {
  const products = await prisma.product.findMany({
    where: { isActive: true },
    orderBy: [{ name: "asc" }],
    select: {
      id: true,
      sku: true,
      name: true,
      pricingType: true,
      dimensionUnit: true,
      priceUnit: true,
      minimumCharge: true,
      // Carried so the point of sale can group by it — a counter with one long
      // list of every product is slower than one with a row of categories.
      category: { select: { id: true, name: true, sortOrder: true } },
    },
  });

  if (products.length === 0) {
    return [];
  }

  // One query for every current price rather than one per product.
  const prices = await prisma.productPrice.findMany({
    where: {
      productId: { in: products.map((product) => product.id) },
      ...currentPriceFilter(manilaDate(at)),
    },
    orderBy: { effectiveFrom: "desc" },
    select: { productId: true, price: true },
  });

  const priceOf = new Map<string, Prisma.Decimal>();

  for (const row of prices) {
    // The list is newest-first, so the first row per product wins.
    if (!priceOf.has(row.productId)) {
      priceOf.set(row.productId, row.price);
    }
  }

  return products
    .map((product) => ({
      ...product,
      price: priceOf.get(product.id) ?? null,
    }))
    // A product with no price in force cannot be quoted, so it cannot be
    // ordered either — offering it would only produce an error on submit.
    .filter((product) => product.price !== null);
}

export async function listCategories(includeInactive = false) {
  return prisma.category.findMany({
    where: includeInactive ? {} : { isActive: true },
    orderBy: [{ sortOrder: "asc" }, { name: "asc" }],
    select: {
      id: true,
      name: true,
      slug: true,
      description: true,
      sortOrder: true,
      isActive: true,
      _count: { select: { products: true } },
    },
  });
}
