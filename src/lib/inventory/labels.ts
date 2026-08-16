import type {
  InventoryMovementType,
  MaterialUnit,
} from "@/generated/prisma/enums";

/**
 * Display labels for materials and stock movements.
 *
 * Split out of `movements.ts` so a **client** component can import it. This
 * module has no runtime dependencies — the enum imports above are type-only and
 * are erased at build time. Importing `movements.ts` from the browser instead
 * would pull in the Prisma client, and with it `node:module`.
 *
 * Keyed by the generated enum types, so adding a unit or a movement type to the
 * schema without adding a label here is a compile error.
 */

export const UNIT_LABELS: Record<MaterialUnit, string> = {
  PIECE: "piece",
  SHEET: "sheet",
  ROLL: "roll",
  METER: "m",
  SQUARE_METER: "sq.m.",
  SQUARE_FOOT: "sq.ft.",
  LITER: "L",
  KILOGRAM: "kg",
  BOX: "box",
};

export const MOVEMENT_LABELS: Record<InventoryMovementType, string> = {
  INITIAL_STOCK: "Opening stock",
  PURCHASE: "Purchase received",
  SALE: "Sold",
  PRODUCTION_USAGE: "Used in production",
  ADJUSTMENT: "Adjustment",
  RETURN: "Returned",
  DAMAGE: "Damaged",
  WASTAGE: "Wastage",
  TRANSFER_IN: "Transferred in",
  TRANSFER_OUT: "Transferred out",
  REVERSAL: "Reversal",
};

/** Label for a unit that arrives as a plain string (e.g. straight from a row). */
export function unitLabel(unit: string): string {
  return (UNIT_LABELS as Record<string, string>)[unit] ?? unit;
}
