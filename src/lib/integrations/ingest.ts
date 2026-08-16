import "server-only";

import { Prisma } from "@/generated/prisma/client";
import type { ExternalOrderStatus } from "@/generated/prisma/enums";
import { writeAuditLog } from "@/lib/audit/audit";
import { prisma } from "@/lib/db/prisma";
import { issueDocumentNumber } from "@/lib/documents/numbering";
import {
  needsAuthorisedRange,
  sequenceFor,
} from "@/lib/documents/sales-document";
import { roundMoney, sumMoney } from "@/lib/money";
import { getLineTaxAt, requireTaxConfigurationAt } from "@/lib/tax/config";

import {
  adapterFor,
  type IntegrationChannel,
  type NormalisedOrder,
} from "./adapter";

/**
 * Turning a marketplace order into one of ours.
 *
 * The pipeline PROJECT_SPEC.md §58 asks for, in order: adapter → external order
 * → **idempotency check** → customer mapping → internal order → payment.
 *
 * **Prices come from the marketplace, and that is deliberate.** Everywhere else
 * in this system a price is loaded from the catalogue and never taken from the
 * caller. Here the money has already changed hands on the marketplace, and
 * re-pricing the line from our own list would produce a figure that contradicts
 * the payout report — which is the number the bank will agree with. The
 * signature check is what makes the payload trustworthy enough for that; an
 * unverified payload never reaches this module.
 */

export class IngestError extends Error {
  readonly code:
    | "CHANNEL_DISABLED"
    | "NO_CUSTOMER"
    | "TOTAL_MISMATCH"
    | "NUMBERING_BLOCKED";

  constructor(code: IngestError["code"], message: string) {
    super(message);
    this.name = "IngestError";
    this.code = code;
  }
}

export type IngestResult = {
  externalOrderId: string;
  status: ExternalOrderStatus;
  /** Set when an internal order exists — new or already there. */
  orderId: string | null;
  orderNumber: string | null;
  /** True when this payload had already been imported. */
  duplicate: boolean;
};

/**
 * Records a payload and imports it.
 *
 * The external order is written **first and separately**, so a payload that
 * fails to import is still on record and can be retried after the reason is
 * fixed. Losing a marketplace order because this system disagreed with it once
 * is not an option — the customer has already paid.
 */
export async function ingestExternalOrder(
  channel: IntegrationChannel,
  payload: unknown,
  userId: string | null,
  at: Date = new Date(),
): Promise<IngestResult> {
  const account = await prisma.integrationAccount.findUnique({
    where: { channel },
    select: { isEnabled: true },
  });

  if (account === null || !account.isEnabled) {
    throw new IngestError(
      "CHANNEL_DISABLED",
      `${channel} is not enabled. Turning a channel off must actually stop it, so nothing is accepted from it.`,
    );
  }

  const normalised = adapterFor(channel).normalise(payload);

  // The idempotency check. `upsert` on (channel, externalId) means a webhook
  // delivered twice — which they all are, eventually — records once.
  const external = await prisma.externalOrder.upsert({
    where: { channel_externalId: { channel, externalId: normalised.externalId } },
    update: {},
    create: {
      channel,
      externalId: normalised.externalId,
      payload: payload as Prisma.InputJsonValue,
      status: "RECEIVED",
    },
    select: { id: true, status: true, orderId: true },
  });

  if (external.orderId !== null) {
    const existing = await prisma.order.findUnique({
      where: { id: external.orderId },
      select: { id: true, orderNumber: true },
    });

    return {
      externalOrderId: external.id,
      status: external.status,
      orderId: existing?.id ?? null,
      orderNumber: existing?.orderNumber ?? null,
      duplicate: true,
    };
  }

  try {
    const order = await importOrder(channel, external.id, normalised, userId, at);

    return {
      externalOrderId: external.id,
      status: "IMPORTED",
      orderId: order.id,
      orderNumber: order.orderNumber,
      duplicate: false,
    };
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "The import failed.";

    await prisma.externalOrder.update({
      where: { id: external.id },
      data: { status: "FAILED", error: message, processedAt: at },
    });

    throw error;
  }
}

/** Retries a payload that failed, after whatever blocked it has been fixed. */
export async function retryExternalOrder(
  externalOrderId: string,
  userId: string,
  at: Date = new Date(),
): Promise<IngestResult> {
  const external = await prisma.externalOrder.findUnique({
    where: { id: externalOrderId },
    select: { id: true, channel: true, payload: true, orderId: true },
  });

  if (external === null) {
    throw new IngestError("NO_CUSTOMER", "That external order no longer exists.");
  }

  if (external.orderId !== null) {
    throw new IngestError(
      "TOTAL_MISMATCH",
      "That order has already been imported.",
    );
  }

  return ingestExternalOrder(external.channel, external.payload, userId, at);
}

/**
 * The customer a marketplace order is booked against.
 *
 * Marketplaces do not give the seller a usable identity — a buyer is a display
 * name and a masked phone number. Booking every one of them as a new customer
 * would fill the list with names nobody can match to a person, so they go
 * against the shared walk-in record with the buyer's details snapshotted onto
 * the document, exactly as a counter sale does.
 */
async function resolveCustomerId(): Promise<string> {
  const walkIn = await prisma.customer.findFirst({
    where: { type: "WALK_IN", status: "ACTIVE" },
    orderBy: { createdAt: "asc" },
    select: { id: true },
  });

  if (walkIn === null) {
    throw new IngestError(
      "NO_CUSTOMER",
      "No walk-in customer exists to book marketplace orders against. Re-run the seed, or add one.",
    );
  }

  return walkIn.id;
}

async function importOrder(
  channel: IntegrationChannel,
  externalOrderId: string,
  normalised: NormalisedOrder,
  userId: string | null,
  at: Date,
): Promise<{ id: string; orderNumber: string }> {
  const customerId = await resolveCustomerId();
  const configuration = await requireTaxConfigurationAt(at);
  const documentType = configuration.salesDocument ?? "SALES_INVOICE";
  const tax = await getLineTaxAt(at);

  // Marketplace SKUs are matched to the catalogue where they exist, so a
  // marketplace sale shows up under the same product as a counter sale. An
  // unmatched line still imports, as a custom line — refusing the order
  // because a SKU is missing would lose a sale that has already been paid for.
  const skus = normalised.lines
    .map((line) => line.sku)
    .filter((sku): sku is string => sku !== undefined && sku !== "");

  const products =
    skus.length === 0
      ? []
      : await prisma.product.findMany({
          where: { sku: { in: skus } },
          select: { id: true, sku: true, pricingType: true },
        });

  const bySku = new Map(products.map((product) => [product.sku, product]));

  const items = normalised.lines.map((line, index) => {
    const product = line.sku === undefined ? undefined : bySku.get(line.sku);
    const unitPrice = new Prisma.Decimal(line.unitPrice);
    const quantity = new Prisma.Decimal(line.quantity);
    const discountAmount = roundMoney(
      new Prisma.Decimal(line.discount ?? "0"),
    );

    const subtotal = roundMoney(unitPrice.times(quantity));
    const netAmount = subtotal.minus(discountAmount);

    return {
      productId: product?.id ?? null,
      sku: line.sku ?? null,
      productName: line.name,
      description: null,
      // A marketplace line is priced per item; the engine's own pricing types
      // do not apply to something this system did not price.
      pricingType: product?.pricingType ?? "QUANTITY",
      dimensionUnit: null,
      priceUnit: null,
      width: null,
      height: null,
      length: null,
      pages: null,
      hours: null,
      customUnits: null,
      quantity,
      unitPrice,
      billableUnits: new Prisma.Decimal(1),
      billableUnitLabel: "item",
      unitSubtotal: roundMoney(unitPrice),
      subtotal,
      discountType: discountAmount.isZero()
        ? null
        : ("AMOUNT" as const),
      discountValue: discountAmount.isZero() ? null : discountAmount,
      discountAmount,
      netAmount,
      taxCategory: tax.category,
      taxRate: new Prisma.Decimal(0),
      taxInclusive: false,
      taxAmount: new Prisma.Decimal(0),
      taxableBase: netAmount,
      total: netAmount,
      derivation: [
        `${channel} order ${normalised.externalId}`,
        `${line.quantity} x ${line.unitPrice} = ${subtotal.toFixed(2)}`,
        ...(discountAmount.isZero()
          ? []
          : [`less seller discount ${discountAmount.toFixed(2)}`]),
      ],
      notes: null,
      sortOrder: index,
    };
  });

  const subtotal = sumMoney(items.map((item) => item.subtotal));
  const discountTotal = sumMoney(items.map((item) => item.discountAmount));
  const total = subtotal.minus(discountTotal);

  // The marketplace's own total is checked against ours rather than trusted:
  // a mismatch means the adapter has misread the payload, and importing it
  // anyway would put a wrong figure into the books and the tax return.
  const claimed = roundMoney(new Prisma.Decimal(normalised.total));

  if (!claimed.equals(total)) {
    throw new IngestError(
      "TOTAL_MISMATCH",
      `${channel} says the order totals ${claimed.toFixed(2)} but its lines add up to ${total.toFixed(2)}. Nothing was imported.`,
    );
  }

  return prisma.$transaction(async (tx) => {
    const orderNumber = await issueDocumentNumber(tx, "ORDER");

    const order = await tx.order.create({
      data: {
        orderNumber: orderNumber.formatted,
        customerId,
        source: channel,
        // The marketplace collected the money before telling us about it.
        status: "PAID",
        subtotal,
        discountTotal,
        taxTotal: new Prisma.Decimal(0),
        total,
        notes: normalised.notes ?? null,
        placedAt:
          normalised.placedAt === undefined
            ? at
            : new Date(normalised.placedAt),
        createdById: userId,
        items: { create: items },
        history: {
          create: [
            {
              fromStatus: null,
              toStatus: "QUOTE",
              reason: `Imported from ${channel}`,
              changedById: userId,
            },
            {
              fromStatus: "QUOTE",
              toStatus: "PAID",
              reason: `Paid on ${channel}`,
              changedById: userId,
            },
          ],
        },
      },
      select: { id: true, orderNumber: true },
    });

    const documentNumber = await issueDocumentNumber(
      tx,
      sequenceFor(documentType),
      {
        requireAuthorisedRange: needsAuthorisedRange(
          documentType,
          configuration.invoiceAuthorisation,
        ),
      },
    );

    const document = await tx.salesDocument.create({
      data: {
        documentNumber: documentNumber.formatted,
        documentType,
        orderId: order.id,
        customerId,
        issuedAt: at,
        subtotal,
        discountTotal,
        taxTotal: new Prisma.Decimal(0),
        total,
        notice: configuration.invoiceNotice,
        // The buyer as the marketplace described them. A masked name on the
        // document is worth more than the shared walk-in record's name.
        buyerName: normalised.buyer?.name ?? null,
        buyerPhone: normalised.buyer?.phone ?? null,
        buyerAddress: normalised.buyer?.address ?? null,
        createdById: userId,
      },
      select: { id: true, documentNumber: true },
    });

    await tx.payment.create({
      data: {
        orderId: order.id,
        salesDocumentId: document.id,
        method: channel,
        amount: total,
        // The marketplace order number is the reference a payout is matched by.
        referenceNumber: normalised.externalId,
        receivedAt: at,
        receivedById: userId,
      },
    });

    await tx.externalOrder.update({
      where: { id: externalOrderId },
      data: { status: "IMPORTED", orderId: order.id, error: null, processedAt: at },
    });

    await writeAuditLog(tx, {
      action: "INTEGRATION_EVENT",
      entityType: "ExternalOrder",
      entityId: externalOrderId,
      userId,
      newValues: {
        channel,
        externalId: normalised.externalId,
        orderNumber: order.orderNumber,
        documentNumber: document.documentNumber,
        total: total.toFixed(2),
      },
    });

    return order;
  });
}
