import { Prisma } from "@/generated/prisma/client";

import type { LengthUnit } from "./types";

/**
 * Linear unit conversion for the pricing engine.
 *
 * The metre is the base unit and every factor below is *exact by definition*
 * (an inch is defined as 25.4 mm), so `ft → m → ft` round-trips without loss.
 * Conversions between the metric and imperial systems can still repeat
 * (1 m = 3.2808398950131233596 ft at decimal.js's 20 significant digits), which
 * is why only money is rounded — never an intermediate dimension.
 */
const METRES_PER_UNIT: Record<LengthUnit, string> = {
  mm: "0.001",
  cm: "0.01",
  m: "1",
  in: "0.0254",
  ft: "0.3048",
};

/** Label shown for a length priced per linear unit. */
const LENGTH_LABELS: Record<LengthUnit, string> = {
  mm: "mm",
  cm: "cm",
  m: "m",
  in: "in",
  ft: "ft",
};

/** Label shown for an area derived from a unit. */
const AREA_LABELS: Record<LengthUnit, string> = {
  mm: "sq.mm.",
  cm: "sq.cm.",
  m: "sq.m.",
  in: "sq.in.",
  ft: "sq.ft.",
};

export function convertLength(
  value: Prisma.Decimal,
  from: LengthUnit,
  to: LengthUnit,
): Prisma.Decimal {
  if (from === to) {
    return value;
  }

  return value.mul(METRES_PER_UNIT[from]).div(METRES_PER_UNIT[to]);
}

export function lengthLabel(unit: LengthUnit): string {
  return LENGTH_LABELS[unit];
}

export function areaLabel(unit: LengthUnit): string {
  return AREA_LABELS[unit];
}
