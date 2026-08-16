import { Prisma } from "@/generated/prisma/client";
import type { OrderStatus, PaymentMethod } from "@/generated/prisma/enums";
import { parseDecimal, sumMoney, type DecimalInput } from "@/lib/money";
import { requiresReference } from "@/lib/pos/checkout-rules";

/**
 * What an order still owes, what may be paid, and what may be given back.
 *
 * Pure — no database — so the arithmetic that decides how much money is owed is
 * testable on its own. Two rules carry the weight here:
 *
 *   1. **A balance is derived, never stored.** Paid is the sum of completed
 *      payments; owed is the total less paid, plus anything refunded — a refund
 *      puts money back on the customer's side of the ledger.
 *   2. **Nothing is ever edited to hide a correction.** A payment taken in
 *      error is voided and a refund is its own record, so both directions stay
 *      visible (PROJECT_SPEC.md §22).
 */

export const FINANCE_ERROR_CODES = [
  "INVALID_AMOUNT",
  "NOTHING_OWED",
  "OVERPAYMENT",
  "NOTHING_TO_REFUND",
  "OVER_REFUND",
  "REFERENCE_REQUIRED",
  "REASON_REQUIRED",
  "DOCUMENT_VOIDED",
  "ORDER_CLOSED",
] as const;

export type FinanceErrorCode = (typeof FINANCE_ERROR_CODES)[number];

export class FinanceError extends Error {
  readonly code: FinanceErrorCode;
  readonly field: string | undefined;

  constructor(code: FinanceErrorCode, message: string, field?: string) {
    super(message);
    this.name = "FinanceError";
    this.code = code;
    this.field = field;
  }
}

const ZERO = new Prisma.Decimal(0);

export type MoneyRow = { amount: DecimalInput };

export type Balance = {
  total: Prisma.Decimal;
  /** Completed payments only. A voided payment is not money in the drawer. */
  paid: Prisma.Decimal;
  refunded: Prisma.Decimal;
  /** What the customer still owes. Never negative. */
  outstanding: Prisma.Decimal;
  /** Paid less refunded — what the business is actually holding. */
  netReceived: Prisma.Decimal;
  settled: boolean;
};

/**
 * The state of an order's money.
 *
 * A refund increases what is outstanding: the sale still stands for its total,
 * and money has gone back. If the shop meant to cancel the sale instead, that
 * is a void, not a refund.
 */
export function balanceOf(
  total: DecimalInput,
  payments: readonly MoneyRow[],
  refunds: readonly MoneyRow[] = [],
): Balance {
  const orderTotal = parseDecimal(total) ?? ZERO;
  const paid = sumMoney(
    payments.map((row) => parseDecimal(row.amount) ?? ZERO),
  );
  const refunded = sumMoney(
    refunds.map((row) => parseDecimal(row.amount) ?? ZERO),
  );

  const netReceived = paid.minus(refunded);
  const outstanding = orderTotal.minus(netReceived);

  return {
    total: orderTotal,
    paid,
    refunded,
    outstanding: outstanding.isNegative() ? ZERO : outstanding,
    netReceived,
    settled: outstanding.lessThanOrEqualTo(0),
  };
}

export type PaymentRequest = {
  method: PaymentMethod;
  amount: DecimalInput;
  referenceNumber?: string | undefined;
};

/**
 * Validates a payment against an existing order.
 *
 * Overpayment is refused rather than absorbed, exactly as at the counter: money
 * recorded above what is owed is revenue the shop never earned. Change belongs
 * to the till, not to the ledger.
 */
export function checkPayment(
  balance: Balance,
  request: PaymentRequest,
): Prisma.Decimal {
  const amount = parseDecimal(request.amount);

  if (amount === null || amount.lte(0)) {
    throw new FinanceError(
      "INVALID_AMOUNT",
      "A payment must be greater than zero.",
      "amount",
    );
  }

  if (balance.outstanding.lessThanOrEqualTo(0)) {
    throw new FinanceError(
      "NOTHING_OWED",
      "This order is already settled. There is nothing left to pay.",
      "amount",
    );
  }

  if (amount.greaterThan(balance.outstanding)) {
    throw new FinanceError(
      "OVERPAYMENT",
      `That is ${amount.minus(balance.outstanding).toFixed(2)} more than the ${balance.outstanding.toFixed(2)} outstanding. Record what settles the order — change is not a payment.`,
      "amount",
    );
  }

  const reference = request.referenceNumber?.trim();

  if (requiresReference(request.method) && (reference ?? "") === "") {
    throw new FinanceError(
      "REFERENCE_REQUIRED",
      `A ${request.method.toLowerCase().replace("_", " ")} payment needs its reference number, or it cannot be matched against the statement.`,
      "referenceNumber",
    );
  }

  return amount;
}

export type RefundRequest = {
  method: PaymentMethod;
  amount: DecimalInput;
  reason: string;
  referenceNumber?: string | undefined;
};

/**
 * Validates a refund.
 *
 * The ceiling is what the business is actually holding — payments taken, less
 * anything already given back. Refunding more than was ever received is not a
 * refund, it is a payment to the customer, and this system has no such concept.
 */
export function checkRefund(
  balance: Balance,
  request: RefundRequest,
  documentVoided = false,
): Prisma.Decimal {
  if (documentVoided) {
    throw new FinanceError(
      "DOCUMENT_VOIDED",
      "That document has been voided, and its payments with it. There is nothing to refund.",
    );
  }

  const amount = parseDecimal(request.amount);

  if (amount === null || amount.lte(0)) {
    throw new FinanceError(
      "INVALID_AMOUNT",
      "A refund must be greater than zero.",
      "amount",
    );
  }

  if (balance.netReceived.lessThanOrEqualTo(0)) {
    throw new FinanceError(
      "NOTHING_TO_REFUND",
      "Nothing has been received against this sale, so there is nothing to give back.",
      "amount",
    );
  }

  if (amount.greaterThan(balance.netReceived)) {
    throw new FinanceError(
      "OVER_REFUND",
      `Only ${balance.netReceived.toFixed(2)} has been received against this sale; ${amount.toFixed(2)} cannot be refunded.`,
      "amount",
    );
  }

  if (request.reason.trim() === "") {
    throw new FinanceError(
      "REASON_REQUIRED",
      "Say why this money is being given back.",
      "reason",
    );
  }

  const reference = request.referenceNumber?.trim();

  if (requiresReference(request.method) && (reference ?? "") === "") {
    throw new FinanceError(
      "REFERENCE_REQUIRED",
      `A ${request.method.toLowerCase().replace("_", " ")} refund needs its reference number, or it cannot be matched against the statement.`,
      "referenceNumber",
    );
  }

  return amount;
}

/**
 * The status an order should take after a payment, or `null` to leave it alone.
 *
 * **Money and production are different axes.** An order that has reached the
 * shop floor and then has its balance settled must stay where it is: moving it
 * to PAID would throw away its place in the queue and tell the printer the job
 * had gone backwards. Only an order still in the payment stages moves.
 */
export function statusAfterPayment(
  current: OrderStatus,
  settled: boolean,
): OrderStatus | null {
  if (
    current !== "QUOTE" &&
    current !== "PENDING_PAYMENT" &&
    current !== "DEPOSIT_PAID"
  ) {
    return null;
  }

  const target: OrderStatus = settled ? "PAID" : "DEPOSIT_PAID";

  return target === current ? null : target;
}

/**
 * The status an order should take after a refund, or `null` to leave it alone.
 *
 * Only a *full* refund makes an order REFUNDED. A partial one leaves the order
 * as it was — some of the work was still paid for, and the refund record says
 * what went back.
 */
export function statusAfterRefund(
  current: OrderStatus,
  balance: Balance,
): OrderStatus | null {
  if (balance.netReceived.greaterThan(0)) {
    return null;
  }

  return current === "PAID" || current === "COMPLETED" ? "REFUNDED" : null;
}
