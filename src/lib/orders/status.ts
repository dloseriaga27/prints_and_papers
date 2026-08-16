import type { OrderStatus } from "@/generated/prisma/enums";

/**
 * The order lifecycle (PROJECT_SPEC.md §17).
 *
 * Pure — no database — so every legal and illegal move is testable. The enum in
 * the schema lists the statuses; it cannot say which moves between them are
 * allowed, and that is the part worth being strict about. An order that can go
 * from COMPLETED back to QUOTE is an order whose history means nothing.
 */

export const ORDER_ERROR_CODES = [
  "INVALID_TRANSITION",
  "TERMINAL_STATUS",
  "REASON_REQUIRED",
  "NOT_ON_HOLD",
  "NO_HOLD_ORIGIN",
  "NOT_EDITABLE",
  "NO_ITEMS",
  "DUPLICATE_LINE",
] as const;

export type OrderErrorCode = (typeof ORDER_ERROR_CODES)[number];

export class OrderError extends Error {
  readonly code: OrderErrorCode;
  readonly field: string | undefined;

  constructor(code: OrderErrorCode, message: string, field?: string) {
    super(message);
    this.name = "OrderError";
    this.code = code;
    this.field = field;
  }
}

/**
 * Where each status may go next.
 *
 * The shape of the map is the specification. Notes on the less obvious edges:
 *
 * - **QUALITY_CHECK → PRINTING.** A failed check means reprinting, and that has
 *   to be a legal move or the shop will work around the system.
 * - **PAID → FOR_PRINTING** without design, for reprints and for work that
 *   arrives print-ready.
 * - **COMPLETED → REFUNDED** only. A completed order is done; the sole thing
 *   that can still happen to it is money going back.
 * - **CANCELLED and REFUNDED are terminal.** Correcting either is a new order,
 *   not a rewind — the invoices and payments hanging off them must stay true.
 * - **ON_HOLD is reached from any live status** and is left with `resume`,
 *   which reads the status it was held from out of the history.
 */
const TRANSITIONS: Record<OrderStatus, readonly OrderStatus[]> = {
  QUOTE: ["PENDING_PAYMENT", "FOR_DESIGN", "ON_HOLD", "CANCELLED"],
  PENDING_PAYMENT: ["DEPOSIT_PAID", "PAID", "ON_HOLD", "CANCELLED"],
  DEPOSIT_PAID: ["PAID", "FOR_DESIGN", "FOR_PRINTING", "ON_HOLD", "CANCELLED"],
  PAID: ["FOR_DESIGN", "FOR_PRINTING", "ON_HOLD", "CANCELLED", "REFUNDED"],
  FOR_DESIGN: ["DESIGN_APPROVED", "ON_HOLD", "CANCELLED"],
  DESIGN_APPROVED: ["FOR_PRINTING", "FOR_DESIGN", "ON_HOLD", "CANCELLED"],
  FOR_PRINTING: ["PRINTING", "ON_HOLD", "CANCELLED"],
  PRINTING: ["QUALITY_CHECK", "ON_HOLD", "CANCELLED"],
  QUALITY_CHECK: ["READY_FOR_PICKUP", "PRINTING", "ON_HOLD", "CANCELLED"],
  READY_FOR_PICKUP: ["COMPLETED", "ON_HOLD", "CANCELLED"],
  COMPLETED: ["REFUNDED"],
  ON_HOLD: ["CANCELLED"],
  CANCELLED: [],
  REFUNDED: [],
};

/** Statuses nothing can leave. */
export const TERMINAL_STATUSES: readonly OrderStatus[] = [
  "CANCELLED",
  "REFUNDED",
];

/**
 * The production lane, in order. Drives the board columns.
 *
 * QUOTE and the payment statuses are absent on purpose: the board is for work
 * in the shop, and a quote nobody has accepted is not work.
 */
export const PRODUCTION_STATUSES: readonly OrderStatus[] = [
  "FOR_DESIGN",
  "DESIGN_APPROVED",
  "FOR_PRINTING",
  "PRINTING",
  "QUALITY_CHECK",
  "READY_FOR_PICKUP",
];

/** Statuses where the order is still live — neither finished nor abandoned. */
export function isOpen(status: OrderStatus): boolean {
  return (
    status !== "COMPLETED" &&
    status !== "CANCELLED" &&
    status !== "REFUNDED"
  );
}

export function isTerminal(status: OrderStatus): boolean {
  return TERMINAL_STATUSES.includes(status);
}

export function isInProduction(status: OrderStatus): boolean {
  return PRODUCTION_STATUSES.includes(status);
}

export function nextStatuses(from: OrderStatus): readonly OrderStatus[] {
  // Keyed by the enum so the lookup is total; `?? []` satisfies
  // `noUncheckedIndexedAccess`, and refusing is the safe default.
  return TRANSITIONS[from] ?? [];
}

export function canTransition(from: OrderStatus, to: OrderStatus): boolean {
  return nextStatuses(from).includes(to);
}

/** Statuses that require a reason before the change is accepted. */
const REASON_REQUIRED: readonly OrderStatus[] = [
  "CANCELLED",
  "ON_HOLD",
  "REFUNDED",
];

export function requiresReason(to: OrderStatus): boolean {
  return REASON_REQUIRED.includes(to);
}

/**
 * Validates a status change.
 *
 * Throws rather than returning a boolean because every caller has to stop, and
 * the message names both statuses — "cannot go from printing to quote" is a
 * usable error, "invalid transition" is not.
 */
export function assertTransition(
  from: OrderStatus,
  to: OrderStatus,
  reason?: string | undefined,
): void {
  if (isTerminal(from) && !canTransition(from, to)) {
    throw new OrderError(
      "TERMINAL_STATUS",
      `A ${label(from)} order is final. Raise a new order rather than reopening this one.`,
    );
  }

  if (!canTransition(from, to)) {
    throw new OrderError(
      "INVALID_TRANSITION",
      `An order cannot go from ${label(from)} to ${label(to)}.`,
    );
  }

  if (requiresReason(to) && (reason === undefined || reason.trim() === "")) {
    throw new OrderError(
      "REASON_REQUIRED",
      `Say why this order is being ${to === "ON_HOLD" ? "put on hold" : label(to).toLowerCase()}.`,
      "reason",
    );
  }
}

/**
 * The status an order returns to when a hold is lifted.
 *
 * Read from the history rather than guessed: the point of recording
 * `fromStatus` is that resuming puts the job back exactly where it was.
 */
export function resumeTarget(
  status: OrderStatus,
  history: readonly { fromStatus: OrderStatus | null; toStatus: OrderStatus }[],
): OrderStatus {
  if (status !== "ON_HOLD") {
    throw new OrderError(
      "NOT_ON_HOLD",
      "That order is not on hold, so there is nothing to resume.",
    );
  }

  // Newest first: the hold being lifted is the most recent one.
  const hold = [...history]
    .reverse()
    .find((entry) => entry.toStatus === "ON_HOLD");

  if (hold?.fromStatus == null) {
    throw new OrderError(
      "NO_HOLD_ORIGIN",
      "No record of what this order was doing before the hold. Set the status explicitly instead.",
    );
  }

  return hold.fromStatus;
}

/**
 * Lines may only change while the order is a quote or awaiting payment.
 *
 * Once money has been taken or the job has reached the shop floor, changing
 * what was ordered rewrites what the customer agreed to pay for.
 */
export function isEditable(status: OrderStatus): boolean {
  return status === "QUOTE" || status === "PENDING_PAYMENT";
}

export const ORDER_STATUS_LABELS: Record<OrderStatus, string> = {
  QUOTE: "Quote",
  PENDING_PAYMENT: "Pending payment",
  DEPOSIT_PAID: "Deposit paid",
  PAID: "Paid",
  FOR_DESIGN: "For design",
  DESIGN_APPROVED: "Design approved",
  FOR_PRINTING: "For printing",
  PRINTING: "Printing",
  QUALITY_CHECK: "Quality check",
  READY_FOR_PICKUP: "Ready for pickup",
  COMPLETED: "Completed",
  ON_HOLD: "On hold",
  CANCELLED: "Cancelled",
  REFUNDED: "Refunded",
};

function label(status: OrderStatus): string {
  return ORDER_STATUS_LABELS[status];
}
