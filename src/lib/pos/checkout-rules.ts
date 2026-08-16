import { Prisma } from "@/generated/prisma/client";
import type { OrderStatus, PaymentMethod } from "@/generated/prisma/enums";
import { parseDecimal, sumMoney, type DecimalInput } from "@/lib/money";

/**
 * The rules of a counter sale.
 *
 * Pure — no database — so the arithmetic that decides how much money changed
 * hands is testable on its own. What lives here is everything that can be
 * decided from the cart, the total and the tendered payments; everything that
 * needs the catalogue or the ledger lives in `checkout.ts`.
 */

export const POS_ERROR_CODES = [
  "EMPTY_CART",
  "INVALID_AMOUNT",
  "NO_PAYMENT",
  "OVERPAYMENT",
  "REFERENCE_REQUIRED",
  "CUSTOMER_REQUIRED",
] as const;

export type PosErrorCode = (typeof POS_ERROR_CODES)[number];

export class PosError extends Error {
  readonly code: PosErrorCode;
  readonly field: string | undefined;

  constructor(code: PosErrorCode, message: string, field?: string) {
    super(message);
    this.name = "PosError";
    this.code = code;
    this.field = field;
  }
}

/**
 * Methods whose money arrives somewhere else and has to be reconcilable.
 *
 * Cash is in the drawer and is its own evidence. A GCash transfer that nobody
 * recorded a reference for cannot be matched against the statement at the end
 * of the day, which is when the discrepancy becomes someone's problem.
 */
const REFERENCE_REQUIRED = new Set<PaymentMethod>([
  "GCASH",
  "MAYA",
  "BANK_TRANSFER",
  "CARD",
  "SHOPEE",
  "TIKTOK_SHOP",
]);

export function requiresReference(method: PaymentMethod): boolean {
  return REFERENCE_REQUIRED.has(method);
}

export type TenderInput = {
  method: PaymentMethod;
  amount: DecimalInput;
  referenceNumber?: string | undefined;
};

export type Tender = {
  method: PaymentMethod;
  amount: Prisma.Decimal;
  referenceNumber: string | undefined;
};

export type Settlement = {
  tenders: Tender[];
  /** Total applied to the order. */
  paid: Prisma.Decimal;
  /** `total - paid`, never negative. */
  balance: Prisma.Decimal;
  /** True when the order is settled in full. */
  settled: boolean;
  /** The status the order lands in. */
  status: OrderStatus;
};

/**
 * Works out what the tendered payments settle, and refuses what cannot happen.
 *
 * **Overpayment is rejected, not absorbed.** A cashier who keys ₱2,000 against
 * a ₱1,800 sale has either mistyped or is thinking of cash tendered, and change
 * is not a payment — silently recording ₱2,000 as received would put ₱200 of
 * revenue into the books that the shop never earned. The POS shows change from
 * what was handed over; only the amount applied is recorded.
 */
export function settle(
  total: DecimalInput,
  inputs: readonly TenderInput[],
): Settlement {
  const orderTotal = parseDecimal(total);

  if (orderTotal === null || orderTotal.isNegative()) {
    throw new PosError("INVALID_AMOUNT", "That is not a total this sale can have.");
  }

  const tenders: Tender[] = [];

  for (const input of inputs) {
    const amount = parseDecimal(input.amount);

    if (amount === null || amount.lte(0)) {
      throw new PosError(
        "INVALID_AMOUNT",
        "A payment must be greater than zero.",
        "amount",
      );
    }

    const reference = input.referenceNumber?.trim();

    if (requiresReference(input.method) && (reference ?? "") === "") {
      throw new PosError(
        "REFERENCE_REQUIRED",
        `A ${input.method.toLowerCase().replace("_", " ")} payment needs its reference number, or it cannot be matched against the statement.`,
        "referenceNumber",
      );
    }

    tenders.push({
      method: input.method,
      amount,
      referenceNumber: reference === "" ? undefined : reference,
    });
  }

  // A zero-value sale — a free reprint, a goodwill replacement — still has to
  // produce a document, and there is no money to record against it. Anything
  // with a price needs a payment.
  if (tenders.length === 0 && orderTotal.greaterThan(0)) {
    throw new PosError(
      "NO_PAYMENT",
      "Record at least one payment to complete the sale.",
      "payments",
    );
  }

  const paid = sumMoney(tenders.map((tender) => tender.amount));

  if (paid.greaterThan(orderTotal)) {
    throw new PosError(
      "OVERPAYMENT",
      `That is ${paid.minus(orderTotal).toFixed(2)} more than the ${orderTotal.toFixed(2)} due. Record what is applied to the sale — change is not a payment.`,
      "amount",
    );
  }

  const balance = orderTotal.minus(paid);
  const settled = balance.isZero();

  return {
    tenders,
    paid,
    balance,
    settled,
    // A deposit is not a paid order, and the shop floor needs to know which it
    // is looking at before it starts work.
    status: settled ? "PAID" : "DEPOSIT_PAID",
  };
}

/** Change owed, given what the customer actually handed over. */
export function changeDue(
  tendered: DecimalInput,
  applied: DecimalInput,
): Prisma.Decimal {
  const given = parseDecimal(tendered) ?? new Prisma.Decimal(0);
  const used = parseDecimal(applied) ?? new Prisma.Decimal(0);
  const change = given.minus(used);

  return change.isNegative() ? new Prisma.Decimal(0) : change;
}
