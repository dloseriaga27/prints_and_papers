import { Prisma } from "@/generated/prisma/client";
import type { InventoryMovementType } from "@/generated/prisma/enums";
import { parseDecimal, type DecimalInput } from "@/lib/money";

/**
 * The rules of the stock ledger.
 *
 * Pure, so every rule here is testable without a database — and because these
 * are the rules that decide whether the shop thinks it has tarpaulin, they are
 * worth testing hard.
 *
 * **The sign convention is fixed by the movement type, never by the caller.**
 * A caller supplies a positive amount and a reason; this module decides whether
 * that lands as `+5` or `-5`. Letting callers pass signed numbers is how a
 * purchase eventually gets recorded as a deduction.
 */

export const INVENTORY_ERROR_CODES = [
  "INVALID_QUANTITY",
  "INVALID_COST",
  "REASON_REQUIRED",
  "INSUFFICIENT_STOCK",
  "DIRECTION_NOT_ALLOWED",
  "ALREADY_REVERSED",
  "CANNOT_REVERSE_REVERSAL",
] as const;

export type InventoryErrorCode = (typeof INVENTORY_ERROR_CODES)[number];

export class InventoryError extends Error {
  readonly code: InventoryErrorCode;
  readonly field: string | undefined;

  constructor(code: InventoryErrorCode, message: string, field?: string) {
    super(message);
    this.name = "InventoryError";
    this.code = code;
    this.field = field;
  }
}

/** Which way a movement type moves stock. */
export type Direction = "in" | "out" | "either";

const DIRECTION: Record<InventoryMovementType, Direction> = {
  INITIAL_STOCK: "in",
  PURCHASE: "in",
  RETURN: "in",
  TRANSFER_IN: "in",

  SALE: "out",
  PRODUCTION_USAGE: "out",
  DAMAGE: "out",
  WASTAGE: "out",
  TRANSFER_OUT: "out",

  // A stocktake can go either way, so the caller states the direction and the
  // reason explains it.
  ADJUSTMENT: "either",
  // A reversal mirrors whatever it undoes, so its direction is not fixed here.
  REVERSAL: "either",
};

/**
 * Types that cannot be recorded without an explanation.
 *
 * Stock disappearing is either an error or a loss; both need a note, or the
 * ledger becomes a list of unexplained shrinkage.
 */
const REASON_REQUIRED = new Set<InventoryMovementType>([
  "ADJUSTMENT",
  "DAMAGE",
  "WASTAGE",
]);

export function movementDirection(type: InventoryMovementType): Direction {
  return DIRECTION[type];
}

export function requiresReason(type: InventoryMovementType): boolean {
  return REASON_REQUIRED.has(type);
}

/** `true` when this type takes stock out, given the direction chosen. */
export function isOutward(
  type: InventoryMovementType,
  chosen?: Direction,
): boolean {
  const direction = movementDirection(type);

  return direction === "either" ? chosen === "out" : direction === "out";
}

export type MovementInput = {
  type: InventoryMovementType;
  /** Always positive. The sign comes from the type. */
  amount: DecimalInput;
  /** Required when the type's direction is "either". */
  direction?: Direction;
  reason?: string | undefined;
  unitCost?: DecimalInput | undefined;
};

/**
 * Validates a movement and returns the **signed** quantity to store.
 *
 * `available` is the material's current balance; pass it so an outward movement
 * can be refused before it drives stock negative.
 */
export function signedQuantity(
  input: MovementInput,
  available: DecimalInput = 0,
): Prisma.Decimal {
  const amount = parseDecimal(input.amount);

  if (amount === null || amount.lte(0)) {
    throw new InventoryError(
      "INVALID_QUANTITY",
      "Quantity must be a number greater than zero.",
      "amount",
    );
  }

  if (input.unitCost !== undefined) {
    const cost = parseDecimal(input.unitCost);

    if (cost === null || cost.isNegative()) {
      throw new InventoryError(
        "INVALID_COST",
        "Unit cost cannot be negative.",
        "unitCost",
      );
    }
  }

  const direction = movementDirection(input.type);

  if (direction === "either" && input.direction === undefined) {
    throw new InventoryError(
      "DIRECTION_NOT_ALLOWED",
      `A ${input.type} must state whether it adds or removes stock.`,
      "direction",
    );
  }

  if (
    requiresReason(input.type) &&
    (input.reason === undefined || input.reason.trim() === "")
  ) {
    throw new InventoryError(
      "REASON_REQUIRED",
      `A reason is required for ${input.type.toLowerCase()}.`,
      "reason",
    );
  }

  const outward = isOutward(input.type, input.direction);
  const signed = outward ? amount.negated() : amount;

  if (outward) {
    const balance = parseDecimal(available) ?? new Prisma.Decimal(0);

    // Stock is a physical count: it cannot go below zero, and a system that
    // lets it is a system nobody trusts.
    if (amount.greaterThan(balance)) {
      throw new InventoryError(
        "INSUFFICIENT_STOCK",
        `Only ${balance.toFixed(2)} in stock; cannot remove ${amount.toFixed(2)}.`,
        "amount",
      );
    }
  }

  return signed;
}

/** Sums a set of movements into a balance. The ledger is the source of truth. */
export function balanceOf(
  movements: readonly { quantity: DecimalInput }[],
): Prisma.Decimal {
  return movements.reduce(
    (total, movement) =>
      total.plus(parseDecimal(movement.quantity) ?? new Prisma.Decimal(0)),
    new Prisma.Decimal(0),
  );
}

/**
 * The mirror of an existing movement.
 *
 * A reversal never edits or deletes the original — both rows stay, and the
 * balance nets out. That is what makes the history explain itself.
 */
export function reversalQuantity(
  original: { quantity: DecimalInput },
  available: DecimalInput = 0,
): Prisma.Decimal {
  const quantity = parseDecimal(original.quantity);

  if (quantity === null || quantity.isZero()) {
    throw new InventoryError(
      "INVALID_QUANTITY",
      "That movement has no quantity to reverse.",
    );
  }

  const mirrored = quantity.negated();

  // Reversing something that added stock removes it again — which can fail if
  // the stock has since been used.
  if (mirrored.isNegative()) {
    const balance = parseDecimal(available) ?? new Prisma.Decimal(0);

    if (mirrored.negated().greaterThan(balance)) {
      throw new InventoryError(
        "INSUFFICIENT_STOCK",
        `Reversing this would need ${mirrored.negated().toFixed(2)} in stock but only ${balance.toFixed(2)} remains.`,
      );
    }
  }

  return mirrored;
}

/** `true` when stock has fallen to or below the reorder level. */
export function needsReorder(
  balance: DecimalInput,
  reorderLevel: DecimalInput,
): boolean {
  const current = parseDecimal(balance);
  const level = parseDecimal(reorderLevel);

  if (current === null || level === null || level.lte(0)) {
    return false;
  }

  return current.lessThanOrEqualTo(level);
}

// Display labels live in ./labels, which is free of runtime dependencies so
// client components can import it without dragging Prisma into the browser.
