import { Prisma } from "@/generated/prisma/client";
import type { PurchaseOrderStatus } from "@/generated/prisma/enums";
import { parseDecimal, roundMoney, sumMoney, type DecimalInput } from "@/lib/money";

/**
 * The rules of a purchase order.
 *
 * Pure — no database, no Prisma client — so the arithmetic and the status
 * machine can be tested exhaustively. Two things live here because getting
 * either wrong is expensive:
 *
 *   1. **Totals are computed, never accepted.** `calculateOrderTotals` takes
 *      quantities and unit costs and returns the subtotal and total. Nothing in
 *      the request body reaches a money column (CLAUDE.md — "Never trust the
 *      browser for totals").
 *   2. **Status transitions are explicit.** A purchase order that can go from
 *      RECEIVED back to DRAFT is a purchase order whose stock movements no
 *      longer mean anything.
 */

export const PURCHASING_ERROR_CODES = [
  "INVALID_QUANTITY",
  "INVALID_COST",
  "NO_ITEMS",
  "DUPLICATE_MATERIAL",
  "INVALID_TRANSITION",
  "NOT_EDITABLE",
  "NOT_RECEIVABLE",
  "OVER_RECEIPT",
  "NOTHING_RECEIVED",
  "REASON_REQUIRED",
] as const;

export type PurchasingErrorCode = (typeof PURCHASING_ERROR_CODES)[number];

export class PurchasingError extends Error {
  readonly code: PurchasingErrorCode;
  readonly field: string | undefined;

  constructor(code: PurchasingErrorCode, message: string, field?: string) {
    super(message);
    this.name = "PurchasingError";
    this.code = code;
    this.field = field;
  }
}

// ---------------------------------------------------------------------------
// Totals
// ---------------------------------------------------------------------------

export type OrderLineInput = {
  materialId: string;
  quantity: DecimalInput;
  unitCost: DecimalInput;
};

export type OrderLine = {
  materialId: string;
  quantity: Prisma.Decimal;
  unitCost: Prisma.Decimal;
  lineTotal: Prisma.Decimal;
};

export type OrderTotals = {
  lines: OrderLine[];
  subtotal: Prisma.Decimal;
  taxTotal: Prisma.Decimal;
  total: Prisma.Decimal;
};

/**
 * Prices the lines of a purchase order.
 *
 * The line total is rounded to centavos and the subtotal is the sum of the
 * *rounded* lines, so the printed lines always add up to the printed subtotal.
 * Summing unrounded lines and rounding once leaves an order whose arithmetic
 * does not check out on paper — the same reason the pricing engine rounds the
 * per-item price before multiplying.
 *
 * `taxTotal` is zero. The shop is non-VAT, so input VAT on a purchase is not
 * creditable and is simply part of what the material cost; splitting it out
 * would imply a credit that cannot be claimed. The column exists for the day
 * that changes — see DEVELOPMENT_PLAN.md, Phase 7.
 */
export function calculateOrderTotals(
  inputs: readonly OrderLineInput[],
): OrderTotals {
  if (inputs.length === 0) {
    throw new PurchasingError(
      "NO_ITEMS",
      "A purchase order needs at least one material.",
      "items",
    );
  }

  const seen = new Set<string>();
  const lines: OrderLine[] = [];

  for (const input of inputs) {
    if (seen.has(input.materialId)) {
      throw new PurchasingError(
        "DUPLICATE_MATERIAL",
        "Each material can appear only once. Combine the quantities instead.",
        "items",
      );
    }

    seen.add(input.materialId);

    const quantity = parseDecimal(input.quantity);

    if (quantity === null || quantity.lte(0)) {
      throw new PurchasingError(
        "INVALID_QUANTITY",
        "Order quantity must be greater than zero.",
        "items",
      );
    }

    const unitCost = parseDecimal(input.unitCost);

    if (unitCost === null || unitCost.isNegative()) {
      throw new PurchasingError(
        "INVALID_COST",
        "Unit cost cannot be negative.",
        "items",
      );
    }

    lines.push({
      materialId: input.materialId,
      quantity,
      unitCost,
      lineTotal: roundMoney(quantity.times(unitCost)),
    });
  }

  const subtotal = sumMoney(lines.map((line) => line.lineTotal));
  const taxTotal = new Prisma.Decimal(0);

  return { lines, subtotal, taxTotal, total: subtotal.plus(taxTotal) };
}

// ---------------------------------------------------------------------------
// Status
// ---------------------------------------------------------------------------

/**
 * Which statuses each status may move to.
 *
 * `RECEIVED` and `CANCELLED` are terminal: once stock has arrived, or the order
 * has been called off, reopening it would let the paperwork disagree with the
 * ledger. A mistake after that point is corrected with a new movement or a new
 * order, not by rewinding this one.
 */
const TRANSITIONS: Record<PurchaseOrderStatus, readonly PurchaseOrderStatus[]> =
  {
    DRAFT: ["ORDERED", "CANCELLED"],
    ORDERED: ["PARTIALLY_RECEIVED", "RECEIVED", "CANCELLED"],
    PARTIALLY_RECEIVED: ["RECEIVED", "CANCELLED"],
    RECEIVED: [],
    CANCELLED: [],
  };

export function canTransition(
  from: PurchaseOrderStatus,
  to: PurchaseOrderStatus,
): boolean {
  // The record is keyed by the enum so the lookup is total; `?? []` only
  // satisfies `noUncheckedIndexedAccess`, and denying is the safe default.
  return (TRANSITIONS[from] ?? []).includes(to);
}

export function assertTransition(
  from: PurchaseOrderStatus,
  to: PurchaseOrderStatus,
): void {
  if (!canTransition(from, to)) {
    throw new PurchasingError(
      "INVALID_TRANSITION",
      `A ${from.toLowerCase().replace("_", " ")} purchase order cannot become ${to.toLowerCase().replace("_", " ")}.`,
    );
  }
}

/**
 * Lines may only be changed while the order is a draft.
 *
 * Once it has been sent to the supplier, editing what was ordered rewrites the
 * document the supplier is filling — and after any receipt it would also let
 * the ordered quantity drop below what has already arrived.
 */
export function isEditable(status: PurchaseOrderStatus): boolean {
  return status === "DRAFT";
}

/** Stock can only arrive against an order that has actually been placed. */
export function isReceivable(status: PurchaseOrderStatus): boolean {
  return status === "ORDERED" || status === "PARTIALLY_RECEIVED";
}

export function isCancellable(status: PurchaseOrderStatus): boolean {
  return canTransition(status, "CANCELLED");
}

// ---------------------------------------------------------------------------
// Receiving
// ---------------------------------------------------------------------------

export type ReceiptLineInput = {
  itemId: string;
  /** Positive. How much arrived now, not the running total. */
  quantity: DecimalInput;
};

export type ReceivableItem = {
  id: string;
  quantity: Prisma.Decimal;
  receivedQuantity: Prisma.Decimal;
};

export type PlannedReceipt = {
  itemId: string;
  /** Positive quantity to add to the ledger. */
  quantity: Prisma.Decimal;
  /** `receivedQuantity` after this receipt. */
  receivedTotal: Prisma.Decimal;
};

/**
 * Works out what a receipt does, and refuses it if it cannot be done.
 *
 * Over-receipt is the failure that quietly inflates stock: more is booked in
 * than was ordered, and the ledger stops agreeing with the delivery notes. It
 * is rejected here, in the service, and by a CHECK constraint.
 *
 * Lines with a blank or zero quantity are skipped rather than rejected — the
 * receiving form lists every outstanding line, and most receipts only fill
 * some of them.
 */
export function planReceipt(
  items: readonly ReceivableItem[],
  inputs: readonly ReceiptLineInput[],
): PlannedReceipt[] {
  const byId = new Map(items.map((item) => [item.id, item]));
  const planned: PlannedReceipt[] = [];

  for (const input of inputs) {
    const quantity = parseDecimal(input.quantity);

    if (quantity === null || quantity.isZero()) {
      continue;
    }

    if (quantity.isNegative()) {
      throw new PurchasingError(
        "INVALID_QUANTITY",
        "A received quantity cannot be negative. To correct a receipt, reverse the stock movement it created.",
        input.itemId,
      );
    }

    const item = byId.get(input.itemId);

    if (item === undefined) {
      throw new PurchasingError(
        "OVER_RECEIPT",
        "That line is not on this purchase order.",
        input.itemId,
      );
    }

    const receivedTotal = item.receivedQuantity.plus(quantity);

    if (receivedTotal.greaterThan(item.quantity)) {
      const outstanding = item.quantity.minus(item.receivedQuantity);

      throw new PurchasingError(
        "OVER_RECEIPT",
        `Only ${outstanding.toFixed(2)} outstanding on that line; cannot receive ${quantity.toFixed(2)}.`,
        input.itemId,
      );
    }

    planned.push({ itemId: item.id, quantity, receivedTotal });
  }

  if (planned.length === 0) {
    throw new PurchasingError(
      "NOTHING_RECEIVED",
      "Enter how much arrived on at least one line.",
      "items",
    );
  }

  return planned;
}

/** The status an order lands in once a receipt has been applied. */
export function statusAfterReceipt(
  items: readonly ReceivableItem[],
): PurchaseOrderStatus {
  const complete = items.every((item) =>
    item.receivedQuantity.greaterThanOrEqualTo(item.quantity),
  );

  return complete ? "RECEIVED" : "PARTIALLY_RECEIVED";
}

/** Still to arrive on a line. Never negative. */
export function outstandingOf(item: ReceivableItem): Prisma.Decimal {
  const outstanding = item.quantity.minus(item.receivedQuantity);

  return outstanding.isNegative() ? new Prisma.Decimal(0) : outstanding;
}
