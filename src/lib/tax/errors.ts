export const TAX_ERROR_CODES = [
  "INVALID_YEAR",
  "INVALID_SEQUENCE",
  "INVALID_MONTH",
  "INVALID_RATE",
  "NEGATIVE_GROSS_SALES",
  "NO_RATE_IN_EFFECT",
  "NO_CONFIGURATION_IN_EFFECT",
  "OVERLAPPING_EFFECTIVE_RANGE",
  "INVALID_EFFECTIVE_RANGE",
  "PERIOD_LOCKED",
  "NO_CHANGE",
] as const;

export type TaxErrorCode = (typeof TAX_ERROR_CODES)[number];

/** Raised by the tax layer. Carries a code so callers can branch on cause. */
export class TaxError extends Error {
  readonly code: TaxErrorCode;
  readonly field: string | undefined;

  constructor(code: TaxErrorCode, message: string, field?: string) {
    super(message);
    this.name = "TaxError";
    this.code = code;
    this.field = field;
  }
}
