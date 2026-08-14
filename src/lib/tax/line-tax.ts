import type { TaxRegistrationType } from "@/generated/prisma/enums";
import { formatUnits, parseDecimal, type DecimalInput } from "@/lib/money";
import type { TaxInput } from "@/lib/pricing";

import { TaxError } from "./errors";

/**
 * Bridge between the tax configuration and the pricing engine.
 *
 * This is the single place that decides whether a sale carries tax on the
 * *invoice line*, and it exists because the two Philippine regimes work in
 * opposite directions:
 *
 *   - **VAT-registered**: output VAT is charged to the customer, itemised on the
 *     invoice, and remitted. It belongs on the line.
 *
 *   - **Non-VAT / percentage tax (NIRC Sec. 116)**: the 3% is a tax on the
 *     seller's own gross sales for the quarter, filed on BIR Form 2551Q. It is
 *     NOT charged to the customer and must never appear as a line item — a
 *     non-VAT seller adding a tax line to an invoice is both wrong and an
 *     exposure. The rate is applied once per period in reporting, by
 *     `computePercentageTax`, not here.
 *
 * So for a non-VAT business every line is `NON_TAXABLE`, and the invoice total
 * is simply the price. The 3% comes out of the margin.
 */
export function resolveLineTax(
  registrationType: TaxRegistrationType,
  vatRate?: DecimalInput | null,
): TaxInput {
  switch (registrationType) {
    case "VAT": {
      if (vatRate === undefined || vatRate === null) {
        throw new TaxError(
          "NO_RATE_IN_EFFECT",
          "A VAT-registered business needs a VAT rate in force to price a line.",
          "vatRate",
        );
      }

      const rate = parseDecimal(vatRate);

      if (rate === null) {
        throw new TaxError("INVALID_RATE", "The VAT rate is not a number.", "vatRate");
      }

      return { category: "TAXABLE", rate: formatUnits(rate), inclusive: false };
    }

    // The percentage tax is the seller's, not the customer's. Nothing is added.
    case "NON_VAT_PERCENTAGE":
      return { category: "NON_TAXABLE" };

    case "VAT_EXEMPT":
      return { category: "VAT_EXEMPT" };

    default: {
      const unknown: never = registrationType;

      throw new TaxError(
        "NO_CONFIGURATION_IN_EFFECT",
        `Unknown tax registration type: ${String(unknown)}.`,
        "registrationType",
      );
    }
  }
}

/**
 * `true` when the regime charges tax on invoice lines. Useful for the UI, which
 * should not offer a tax column at all under a non-VAT registration.
 */
export function chargesLineTax(registrationType: TaxRegistrationType): boolean {
  return registrationType === "VAT";
}
