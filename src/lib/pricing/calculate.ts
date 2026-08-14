import { Prisma } from "@/generated/prisma/client";
import {
  formatPeso,
  formatUnits,
  parseDecimal,
  roundMoney,
  sumMoney,
} from "@/lib/money";

import {
  DISCOUNT_TYPES,
  LENGTH_UNITS,
  PRICING_TYPES,
  PricingError,
  TAX_CATEGORIES,
  type DecimalInput,
  type DiscountInput,
  type LengthUnit,
  type PriceLineInput,
  type PriceLineResult,
  type PriceTotals,
  type PricingErrorCode,
  type PricingType,
  type TaxCategory,
  type TaxInput,
} from "./types";
import { areaLabel, convertLength, lengthLabel } from "./units";

/**
 * The pricing engine (PROJECT_SPEC.md §8).
 *
 * Pure and synchronous: no database, no session, no I/O. That is what makes it
 * reusable across POS, orders and quotes, and trivially testable.
 *
 * It is *not* a source of authority on its own — the caller must load prices,
 * dimensions limits and the tax configuration from the database and pass them
 * in. The client may run this for a live preview, but the server always
 * recalculates (CLAUDE.md — "Business logic").
 *
 * Rounding policy, chosen so a printed invoice line always adds up:
 *
 *   1. Billable units are never rounded (a 100 cm x 200 cm tarpaulin priced per
 *      sq.ft. has a repeating area).
 *   2. The per-item price IS rounded to centavos, then multiplied by quantity.
 *      Rounding the other way round produces receipts where the displayed unit
 *      price times the quantity does not equal the printed line total.
 *   3. Discount and tax are each rounded to centavos.
 */

const DEFAULT_DIMENSION_UNIT: LengthUnit = "ft";

const ZERO = new Prisma.Decimal(0);
const ONE = new Prisma.Decimal(1);
const HUNDRED = new Prisma.Decimal(100);

/** Tax applied when the caller supplies none. See `resolveTax`. */
const NO_TAX: TaxInput = { category: "NON_TAXABLE" };

function fail(
  code: PricingErrorCode,
  message: string,
  field?: string,
): never {
  throw new PricingError(code, message, field);
}

function toDecimal(value: DecimalInput, field: string): Prisma.Decimal {
  const parsed = parseDecimal(value);

  if (parsed === null) {
    fail("INVALID_NUMBER", `${field} must be a finite number.`, field);
  }

  return parsed;
}

/** Reads a required, strictly positive measurement. */
function requiredPositive(
  value: DecimalInput | undefined,
  field: string,
  missingCode: PricingErrorCode,
  invalidCode: PricingErrorCode,
  pricingType: PricingType,
): Prisma.Decimal {
  if (value === undefined || value === "") {
    fail(missingCode, `${field} is required for ${pricingType} pricing.`, field);
  }

  const decimal = toDecimal(value, field);

  if (decimal.lte(ZERO)) {
    fail(invalidCode, `${field} must be greater than zero.`, field);
  }

  return decimal;
}

function requiredUnit(
  value: LengthUnit | undefined,
  field: string,
  fallback: LengthUnit,
): LengthUnit {
  if (value === undefined) {
    return fallback;
  }

  if (!LENGTH_UNITS.includes(value)) {
    fail(
      "INVALID_UNIT",
      `${field} must be one of ${LENGTH_UNITS.join(", ")}.`,
      field,
    );
  }

  return value;
}

type BillableUnits = {
  units: Prisma.Decimal;
  /** Singular label: "item", "sq.ft.", "page", "hour". */
  label: string;
  /** Derivation of the units, when it is not self-evident. */
  step: string | null;
};

/**
 * Billable units for ONE item.
 *
 * FIXED and QUANTITY are arithmetically identical (one billable unit each) and
 * differ only in intent: FIXED is a flat price per item, QUANTITY is a per-piece
 * rate. Both are kept because the catalogue and the receipt distinguish them.
 */
function billableUnitsFor(input: PriceLineInput): BillableUnits {
  const { pricingType } = input;

  switch (pricingType) {
    case "FIXED":
    case "QUANTITY":
      return { units: ONE, label: "item", step: null };

    case "AREA_SQFT":
    case "AREA_SQM": {
      const target: LengthUnit = pricingType === "AREA_SQFT" ? "ft" : "m";
      const entered = requiredUnit(
        input.dimensionUnit,
        "dimensionUnit",
        DEFAULT_DIMENSION_UNIT,
      );

      const width = requiredPositive(
        input.width,
        "width",
        "MISSING_DIMENSION",
        "INVALID_DIMENSION",
        pricingType,
      );
      const height = requiredPositive(
        input.height,
        "height",
        "MISSING_DIMENSION",
        "INVALID_DIMENSION",
        pricingType,
      );

      const widthInTarget = convertLength(width, entered, target);
      const heightInTarget = convertLength(height, entered, target);
      const area = widthInTarget.mul(heightInTarget);
      const label = areaLabel(target);

      const entry = lengthLabel(entered);
      const step = `${formatUnits(width)} ${entry} x ${formatUnits(height)} ${entry} = ${formatUnits(area)} ${label}`;

      return { units: area, label, step };
    }

    case "LENGTH": {
      const entered = requiredUnit(
        input.dimensionUnit,
        "dimensionUnit",
        DEFAULT_DIMENSION_UNIT,
      );
      // A length may be entered in one unit and priced in another — e.g. vinyl
      // measured in centimetres but quoted per metre.
      const priced = requiredUnit(input.priceUnit, "priceUnit", entered);

      const length = requiredPositive(
        input.length,
        "length",
        "MISSING_DIMENSION",
        "INVALID_DIMENSION",
        pricingType,
      );

      const converted = convertLength(length, entered, priced);
      const label = lengthLabel(priced);

      const step =
        entered === priced
          ? null
          : `${formatUnits(length)} ${lengthLabel(entered)} = ${formatUnits(converted)} ${label}`;

      return { units: converted, label, step };
    }

    case "PAGES": {
      const pages = requiredPositive(
        input.pages,
        "pages",
        "MISSING_PAGES",
        "INVALID_PAGES",
        pricingType,
      );

      if (!pages.isInteger()) {
        fail("INVALID_PAGES", "pages must be a whole number.", "pages");
      }

      return { units: pages, label: "page", step: null };
    }

    case "HOURS": {
      const hours = requiredPositive(
        input.hours,
        "hours",
        "MISSING_HOURS",
        "INVALID_HOURS",
        pricingType,
      );

      return { units: hours, label: "hour", step: null };
    }

    case "CUSTOM": {
      const units = requiredPositive(
        input.customUnits,
        "customUnits",
        "MISSING_CUSTOM_UNITS",
        "INVALID_CUSTOM_UNITS",
        pricingType,
      );

      return { units, label: "unit", step: null };
    }

    default: {
      // Exhaustiveness guard: `pricingType` is `never` here, but the value can
      // still be anything at runtime if a caller skipped validation.
      const unknown: never = pricingType;

      return fail(
        "INVALID_PRICING_TYPE",
        `Unknown pricing type: ${String(unknown)}.`,
        "pricingType",
      );
    }
  }
}

function resolveDiscount(
  discount: DiscountInput | undefined,
  subtotal: Prisma.Decimal,
): { amount: Prisma.Decimal; step: string | null } {
  if (discount === undefined) {
    return { amount: ZERO, step: null };
  }

  if (!DISCOUNT_TYPES.includes(discount.type)) {
    fail(
      "INVALID_DISCOUNT_TYPE",
      `discount.type must be one of ${DISCOUNT_TYPES.join(", ")}.`,
      "discount.type",
    );
  }

  const value = toDecimal(discount.value, "discount.value");

  if (value.isNegative()) {
    fail("INVALID_DISCOUNT", "discount.value cannot be negative.", "discount.value");
  }

  if (discount.type === "PERCENTAGE") {
    if (value.gt(HUNDRED)) {
      fail(
        "INVALID_DISCOUNT",
        "A percentage discount cannot exceed 100%.",
        "discount.value",
      );
    }

    const amount = roundMoney(subtotal.mul(value).div(HUNDRED));

    return {
      amount,
      step: `Less ${formatUnits(value)}% discount = -${formatPeso(amount)}`,
    };
  }

  const amount = roundMoney(value);

  // Rejected rather than clamped: an amount above the line total is a data
  // entry error, and silently absorbing it would understate the discount that
  // was actually keyed in.
  if (amount.gt(subtotal)) {
    fail(
      "DISCOUNT_EXCEEDS_SUBTOTAL",
      `A discount of ${formatPeso(amount)} exceeds the line subtotal of ${formatPeso(subtotal)}.`,
      "discount.value",
    );
  }

  return { amount, step: `Less discount = -${formatPeso(amount)}` };
}

type ResolvedTax = {
  category: TaxCategory;
  rate: Prisma.Decimal;
  inclusive: boolean;
  amount: Prisma.Decimal;
  base: Prisma.Decimal;
  step: string;
};

/**
 * Applies tax to the net amount.
 *
 * The rate and category always come from the caller — nothing here assumes the
 * business is VAT-registered, or that any particular rate applies. That is a
 * configuration question (see BIR_REQUIREMENTS.md), and the default when no tax
 * is supplied is NON_TAXABLE, never a guessed rate.
 */
function resolveTax(
  tax: TaxInput | undefined,
  netAmount: Prisma.Decimal,
): ResolvedTax {
  const { category, rate: rawRate, inclusive = false } = tax ?? NO_TAX;

  if (!TAX_CATEGORIES.includes(category)) {
    fail(
      "INVALID_TAX_CATEGORY",
      `tax.category must be one of ${TAX_CATEGORIES.join(", ")}.`,
      "tax.category",
    );
  }

  if (category !== "TAXABLE") {
    if (rawRate !== undefined && !toDecimal(rawRate, "tax.rate").isZero()) {
      fail(
        "TAX_RATE_NOT_APPLICABLE",
        `A tax rate cannot be applied to a ${category} line.`,
        "tax.rate",
      );
    }

    const step =
      category === "VAT_EXEMPT"
        ? "VAT-exempt: no tax"
        : category === "ZERO_RATED"
          ? "Zero-rated: no tax"
          : "Not subject to tax";

    return {
      category,
      rate: ZERO,
      inclusive: false,
      amount: ZERO,
      base: netAmount,
      step,
    };
  }

  if (rawRate === undefined) {
    fail(
      "MISSING_TAX_RATE",
      "tax.rate is required for a TAXABLE line.",
      "tax.rate",
    );
  }

  const rate = toDecimal(rawRate, "tax.rate");

  if (rate.isNegative() || rate.gt(HUNDRED)) {
    fail("INVALID_TAX_RATE", "tax.rate must be between 0 and 100.", "tax.rate");
  }

  if (inclusive) {
    // Extract tax from a price that already contains it. The base is rounded
    // and the tax derived by subtraction, so base + tax === net exactly.
    const base = roundMoney(netAmount.div(ONE.plus(rate.div(HUNDRED))));
    const amount = netAmount.minus(base);

    return {
      category,
      rate,
      inclusive,
      amount,
      base,
      step: `Tax ${formatUnits(rate)}% included in ${formatPeso(netAmount)} = ${formatPeso(amount)}`,
    };
  }

  const amount = roundMoney(netAmount.mul(rate).div(HUNDRED));

  return {
    category,
    rate,
    inclusive,
    amount,
    base: netAmount,
    step: `Tax ${formatUnits(rate)}% added on ${formatPeso(netAmount)} = ${formatPeso(amount)}`,
  };
}

/** Prices a single line. Throws `PricingError` on invalid input. */
export function calculatePriceLine(input: PriceLineInput): PriceLineResult {
  if (!PRICING_TYPES.includes(input.pricingType)) {
    fail(
      "INVALID_PRICING_TYPE",
      `pricingType must be one of ${PRICING_TYPES.join(", ")}.`,
      "pricingType",
    );
  }

  const unitPrice = toDecimal(input.unitPrice, "unitPrice");

  // Zero is allowed (freebies, replacement reprints); negative is not — a
  // reduction is a discount, and a reversal is its own record.
  if (unitPrice.isNegative()) {
    fail("INVALID_UNIT_PRICE", "unitPrice cannot be negative.", "unitPrice");
  }

  const quantity = toDecimal(input.quantity, "quantity");

  if (quantity.lte(ZERO) || !quantity.isInteger()) {
    fail(
      "INVALID_QUANTITY",
      "quantity must be a whole number greater than zero.",
      "quantity",
    );
  }

  const { units, label, step: unitsStep } = billableUnitsFor(input);

  const unitSubtotal = roundMoney(units.mul(unitPrice));
  const subtotal = roundMoney(unitSubtotal.mul(quantity));

  const discount = resolveDiscount(input.discount, subtotal);
  const netAmount = subtotal.minus(discount.amount);
  const tax = resolveTax(input.tax, netAmount);
  const total = tax.inclusive ? netAmount : netAmount.plus(tax.amount);

  const steps: string[] = [];

  if (unitsStep !== null) {
    steps.push(unitsStep);
  }

  steps.push(
    `${formatUnits(units)} ${label} x ${formatPeso(unitPrice)} = ${formatPeso(unitSubtotal)}`,
  );

  if (!quantity.equals(ONE)) {
    steps.push(
      `${formatPeso(unitSubtotal)} x ${formatUnits(quantity)} = ${formatPeso(subtotal)}`,
    );
  }

  if (discount.step !== null) {
    steps.push(discount.step);
  }

  steps.push(tax.step);
  steps.push(`Total = ${formatPeso(total)}`);

  return {
    pricingType: input.pricingType,
    billableUnits: units,
    billableUnitLabel: label,
    unitPrice,
    quantity,
    unitSubtotal,
    subtotal,
    discountAmount: discount.amount,
    netAmount,
    taxCategory: tax.category,
    taxRate: tax.rate,
    taxInclusive: tax.inclusive,
    taxAmount: tax.amount,
    taxableBase: tax.base,
    total,
    steps,
  };
}

/**
 * Aggregates priced lines. Every input is already rounded to centavos, so the
 * totals are exact sums — no further rounding is applied or needed.
 */
export function calculatePriceTotals(
  lines: readonly PriceLineResult[],
): PriceTotals {
  const netIn = (category: TaxCategory): Prisma.Decimal =>
    sumMoney(
      lines
        .filter((line) => line.taxCategory === category)
        .map((line) => line.netAmount),
    );

  return {
    lineCount: lines.length,
    subtotal: sumMoney(lines.map((line) => line.subtotal)),
    discountTotal: sumMoney(lines.map((line) => line.discountAmount)),
    netTotal: sumMoney(lines.map((line) => line.netAmount)),
    taxableSales: sumMoney(
      lines
        .filter((line) => line.taxCategory === "TAXABLE")
        .map((line) => line.taxableBase),
    ),
    exemptSales: netIn("VAT_EXEMPT"),
    zeroRatedSales: netIn("ZERO_RATED"),
    nonTaxableSales: netIn("NON_TAXABLE"),
    taxTotal: sumMoney(lines.map((line) => line.taxAmount)),
    grandTotal: sumMoney(lines.map((line) => line.total)),
  };
}

/** Prices a whole cart in one call. */
export function calculatePrice(inputs: readonly PriceLineInput[]): {
  lines: PriceLineResult[];
  totals: PriceTotals;
} {
  const lines = inputs.map((input) => calculatePriceLine(input));

  return { lines, totals: calculatePriceTotals(lines) };
}
