import "server-only";

import type { Prisma } from "@/generated/prisma/client";
import { writeAuditLog } from "@/lib/audit/audit";
import { quoteProductLine, type QuotedLine } from "@/lib/catalog/quote";
import { prisma } from "@/lib/db/prisma";
import { issueDocumentNumber } from "@/lib/documents/numbering";
import {
  needsAuthorisedRange,
  sequenceFor,
} from "@/lib/documents/sales-document";
import { calculatePriceTotals } from "@/lib/pricing";
import { requireTaxConfigurationAt } from "@/lib/tax/config";
import type { CheckoutInput } from "@/validations/pos";

import { PosError, settle, type Settlement } from "./checkout-rules";

/**
 * A counter sale, start to finish, in one transaction.
 *
 * The order in CLAUDE.md — "POS":
 *
 *   validate cart → load authoritative products/prices → calculate totals on
 *   the server → create order → create order items → create the sales document
 *   → create payments → create audit events → commit
 *
 * If any step fails the whole thing rolls back, so there is never an order with
 * no document, a document with no payment, or money recorded against a sale
 * that does not exist.
 *
 * **Stock validation and consumption are absent, and that is a gap, not an
 * oversight.** Deducting stock needs to know which materials a product consumes
 * and how much, and there is no bill of materials yet. `Product.trackInventory`
 * exists but has nothing to point at. Rather than invent a Product↔Material
 * link here, the step is left out and recorded as the outstanding piece of the
 * POS flow — see DEVELOPMENT_PLAN.md, Phase 9.
 */

export class PosCustomerNotFoundError extends Error {
  constructor(id: string) {
    super(`No customer with id ${id}.`);
    this.name = "PosCustomerNotFoundError";
  }
}

export type CheckoutResult = {
  orderId: string;
  orderNumber: string;
  documentId: string;
  documentNumber: string;
  settlement: Settlement;
};

/** Prices the cart against the catalogue. Nothing here trusts the request. */
async function priceCart(
  input: CheckoutInput,
  at: Date,
): Promise<QuotedLine[]> {
  const quoted: QuotedLine[] = [];

  for (const item of input.items) {
    quoted.push(
      await quoteProductLine(
        item.productId,
        {
          quantity: item.quantity,
          ...(item.width === undefined ? {} : { width: item.width }),
          ...(item.height === undefined ? {} : { height: item.height }),
          ...(item.length === undefined ? {} : { length: item.length }),
          ...(item.pages === undefined ? {} : { pages: item.pages }),
          ...(item.hours === undefined ? {} : { hours: item.hours }),
          ...(item.customUnits === undefined
            ? {}
            : { customUnits: item.customUnits }),
          ...(item.discountType === undefined || item.discountValue === undefined
            ? {}
            : {
                discount: {
                  type: item.discountType,
                  value: item.discountValue,
                },
              }),
        },
        at,
      ),
    );
  }

  return quoted;
}

function toItemRows(quoted: readonly QuotedLine[], input: CheckoutInput) {
  return quoted.map((line, index) => {
    const item = input.items[index];

    return {
      productId: line.productId,
      sku: line.sku,
      productName: line.productName,
      description: null,
      pricingType: line.pricingType,
      dimensionUnit: null,
      priceUnit: null,
      width: item?.width === undefined ? null : String(item.width),
      height: item?.height === undefined ? null : String(item.height),
      length: item?.length === undefined ? null : String(item.length),
      pages: item?.pages === undefined ? null : String(item.pages),
      hours: item?.hours === undefined ? null : String(item.hours),
      customUnits:
        item?.customUnits === undefined ? null : String(item.customUnits),
      quantity: line.quantity,
      unitPrice: line.unitPrice,
      billableUnits: line.billableUnits,
      billableUnitLabel: line.billableUnitLabel,
      unitSubtotal: line.unitSubtotal,
      subtotal: line.subtotal,
      discountType: item?.discountType ?? null,
      discountValue:
        item?.discountValue === undefined ? null : String(item.discountValue),
      discountAmount: line.discountAmount,
      netAmount: line.netAmount,
      taxCategory: line.taxCategory,
      taxRate: line.taxRate,
      taxInclusive: line.taxInclusive,
      taxAmount: line.taxAmount,
      taxableBase: line.taxableBase,
      total: line.total,
      derivation: line.steps,
      notes: item?.notes ?? null,
      sortOrder: index,
    };
  });
}

export async function checkout(
  input: CheckoutInput,
  userId: string,
  at: Date = new Date(),
): Promise<CheckoutResult> {
  // Priced before the transaction opens. Quoting reads the catalogue and the
  // tax configuration, and a failure there should not hold a document number
  // — which, under a BIR-authorised range, is a finite resource.
  const quoted = await priceCart(input, at);
  const totals = calculatePriceTotals(quoted);
  const orderTotal = totals.subtotal
    .minus(totals.discountTotal)
    .plus(totals.taxTotal);

  // Checked against the server's total, never the browser's.
  const settlement = settle(orderTotal, input.payments);

  const configuration = await requireTaxConfigurationAt(at);
  const documentType = configuration.salesDocument ?? "SALES_INVOICE";

  return prisma.$transaction(async (tx) => {
    const customer = await tx.customer.findUnique({
      where: { id: input.customerId },
      select: { id: true, status: true },
    });

    if (customer === null) {
      throw new PosCustomerNotFoundError(input.customerId);
    }

    if (customer.status === "ARCHIVED") {
      throw new PosError(
        "CUSTOMER_REQUIRED",
        "That customer is archived. Pick another before taking payment.",
        "customerId",
      );
    }

    const orderNumber = await issueDocumentNumber(tx, "ORDER");

    const order = await tx.order.create({
      data: {
        orderNumber: orderNumber.formatted,
        customerId: input.customerId,
        source: "POS",
        status: settlement.status,
        subtotal: totals.subtotal,
        discountTotal: totals.discountTotal,
        taxTotal: totals.taxTotal,
        total: orderTotal,
        notes: input.notes ?? null,
        placedAt: at,
        createdById: userId,
        items: { create: toItemRows(quoted, input) },
        history: {
          create: [
            {
              fromStatus: null,
              toStatus: "QUOTE",
              reason: "Sale started at the point of sale",
              changedById: userId,
            },
            {
              fromStatus: "QUOTE",
              toStatus: settlement.status,
              reason: settlement.settled
                ? "Paid in full at the point of sale"
                : "Deposit taken at the point of sale",
              changedById: userId,
            },
          ],
        },
      },
      select: { id: true, orderNumber: true },
    });

    // The number comes last among the reads that can fail, and inside the
    // transaction: a rolled-back sale returns its serial rather than leaving a
    // gap, and a gap in a BIR-authorised series is something an examiner asks
    // about.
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
        customerId: input.customerId,
        issuedAt: at,
        subtotal: totals.subtotal,
        discountTotal: totals.discountTotal,
        taxTotal: totals.taxTotal,
        total: orderTotal,
        // Copied, not referenced: a reprint has to match the paper the customer
        // was handed, even after the configuration moves on.
        notice: configuration.invoiceNotice,
        // Optional, and only ever what the counter was told. Absent details
        // leave the document identifying the customer record it was booked
        // against, which for a counter sale is the shared walk-in row.
        buyerName: input.buyer?.name ?? null,
        buyerPhone: input.buyer?.phone ?? null,
        buyerAddress: input.buyer?.address ?? null,
        createdById: userId,
      },
      select: { id: true, documentNumber: true, documentType: true },
    });

    for (const tender of settlement.tenders) {
      await tx.payment.create({
        data: {
          orderId: order.id,
          salesDocumentId: document.id,
          method: tender.method,
          amount: tender.amount,
          referenceNumber: tender.referenceNumber ?? null,
          receivedAt: at,
          receivedById: userId,
        },
      });
    }

    await writeAuditLog(tx, {
      action: "POS_SALE_COMPLETED",
      entityType: "SalesDocument",
      entityId: document.id,
      userId,
      newValues: {
        orderNumber: order.orderNumber,
        documentNumber: document.documentNumber,
        documentType: document.documentType,
        total: orderTotal.toFixed(2),
        paid: settlement.paid.toFixed(2),
        balance: settlement.balance.toFixed(2),
        methods: settlement.tenders.map((tender) => tender.method),
      },
    });

    return {
      orderId: order.id,
      orderNumber: order.orderNumber,
      documentId: document.id,
      documentNumber: document.documentNumber,
      settlement,
    };
  });
}

/**
 * Voids a sales document.
 *
 * Never a delete. The document keeps its number — the number was issued, and a
 * series with a hole in it is worse than a series with a void in it — and the
 * payments against it are voided with it, in the same transaction.
 */
export async function voidSalesDocument(
  id: string,
  reason: string,
  userId: string,
): Promise<void> {
  await prisma.$transaction(async (tx) => {
    const document = await tx.salesDocument.findUnique({
      where: { id },
      select: {
        id: true,
        documentNumber: true,
        voidedAt: true,
        orderId: true,
      },
    });

    if (document === null) {
      throw new PosError("INVALID_AMOUNT", "That document no longer exists.");
    }

    if (document.voidedAt !== null) {
      throw new PosError(
        "INVALID_AMOUNT",
        `${document.documentNumber} has already been voided.`,
      );
    }

    const now = new Date();

    await tx.salesDocument.update({
      where: { id },
      data: { voidedAt: now, voidedReason: reason, voidedById: userId },
    });

    await tx.payment.updateMany({
      where: { salesDocumentId: id, status: "COMPLETED" },
      data: { status: "VOIDED", voidedAt: now, voidedReason: reason },
    });

    await writeAuditLog(tx, {
      action: "INVOICE_VOIDED",
      entityType: "SalesDocument",
      entityId: id,
      userId,
      newValues: { documentNumber: document.documentNumber, reason },
    });
  });
}

/** What has actually been received against an order. Voided payments excluded. */
export async function amountPaid(
  orderId: string,
): Promise<Prisma.Decimal | null> {
  const total = await prisma.payment.aggregate({
    where: { orderId, status: "COMPLETED" },
    _sum: { amount: true },
  });

  return total._sum.amount;
}

export { PosError } from "./checkout-rules";
