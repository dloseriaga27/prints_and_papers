import "server-only";

import { getLineTaxAt } from "@/lib/tax/config";
import {
  calculatePriceLine,
  PricingError,
  type PriceLineResult,
} from "@/lib/pricing";

import { getProduct, getProductPriceAt } from "./queries";

/**
 * Prices a catalogue product for a customer.
 *
 * This is the join between the catalogue, the tax configuration and the pricing
 * engine, and it is the *only* place a sale price should come from. Note what
 * it does not accept: a unit price. The caller supplies the product and the
 * measurements; the price is loaded from the catalogue and the tax treatment
 * from the configuration in force on the date (CLAUDE.md — "Never trust the
 * browser for ... product prices").
 */

export class QuoteError extends Error {
  readonly code: "PRODUCT_NOT_FOUND" | "PRODUCT_INACTIVE" | "NO_PRICE";

  constructor(
    code: "PRODUCT_NOT_FOUND" | "PRODUCT_INACTIVE" | "NO_PRICE",
    message: string,
  ) {
    super(message);
    this.name = "QuoteError";
    this.code = code;
  }
}

export type QuoteMeasurements = {
  quantity: string | number;
  width?: string | number;
  height?: string | number;
  length?: string | number;
  pages?: string | number;
  hours?: string | number;
  customUnits?: string | number;
  discount?: { type: "PERCENTAGE" | "AMOUNT"; value: string | number };
};

export type QuotedLine = PriceLineResult & {
  productId: string;
  sku: string;
  productName: string;
  /** True when the minimum charge replaced the calculated total. */
  minimumChargeApplied: boolean;
};

/**
 * Quotes one line.
 *
 * `at` decides which catalogue price and which tax configuration apply, so a
 * back-dated quote reproduces exactly.
 */
export async function quoteProductLine(
  productId: string,
  measurements: QuoteMeasurements,
  at: Date = new Date(),
): Promise<QuotedLine> {
  const product = await getProduct(productId, at);

  if (product === null) {
    throw new QuoteError("PRODUCT_NOT_FOUND", "That product does not exist.");
  }

  if (!product.isActive) {
    throw new QuoteError(
      "PRODUCT_INACTIVE",
      `${product.name} is not currently for sale.`,
    );
  }

  const priceRow = await getProductPriceAt(productId, at);

  if (priceRow === null) {
    throw new QuoteError(
      "NO_PRICE",
      `${product.name} has no price in force on ${at.toISOString().slice(0, 10)}.`,
    );
  }

  const tax = await getLineTaxAt(at);

  const line = calculatePriceLine({
    pricingType: product.pricingType,
    // Decimal is passed straight through: converting via a float here would
    // undo the point of storing money as Decimal.
    unitPrice: priceRow.price,
    quantity: measurements.quantity,
    ...(measurements.width === undefined ? {} : { width: measurements.width }),
    ...(measurements.height === undefined
      ? {}
      : { height: measurements.height }),
    ...(measurements.length === undefined
      ? {}
      : { length: measurements.length }),
    ...(measurements.pages === undefined ? {} : { pages: measurements.pages }),
    ...(measurements.hours === undefined ? {} : { hours: measurements.hours }),
    ...(measurements.customUnits === undefined
      ? {}
      : { customUnits: measurements.customUnits }),
    ...(product.dimensionUnit === null
      ? {}
      : { dimensionUnit: product.dimensionUnit }),
    ...(product.priceUnit === null ? {} : { priceUnit: product.priceUnit }),
    ...(measurements.discount === undefined
      ? {}
      : { discount: measurements.discount }),
    tax,
  });

  // A minimum charge is a floor on the line, applied before discount and tax
  // would be misleading — it is what the shop will not go below for the work,
  // so it replaces the calculated subtotal and the line is recalculated.
  if (
    product.minimumCharge !== null &&
    line.subtotal.lessThan(product.minimumCharge)
  ) {
    const floored = calculatePriceLine({
      pricingType: "FIXED",
      unitPrice: product.minimumCharge,
      quantity: 1,
      ...(measurements.discount === undefined
        ? {}
        : { discount: measurements.discount }),
      tax,
    });

    return {
      ...floored,
      steps: [
        ...line.steps.slice(0, -1),
        `Minimum charge applies: ${product.minimumCharge.toFixed(2)}`,
        ...floored.steps.slice(1),
      ],
      productId: product.id,
      sku: product.sku,
      productName: product.name,
      minimumChargeApplied: true,
    };
  }

  return {
    ...line,
    productId: product.id,
    sku: product.sku,
    productName: product.name,
    minimumChargeApplied: false,
  };
}

export { PricingError };
