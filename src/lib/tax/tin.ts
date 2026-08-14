/**
 * Taxpayer Identification Number parsing and formatting.
 *
 * A TIN is nine digits plus a branch code (`00000` for a head office), and it is
 * written and spoken in several ways: `669891847`, `669-891-847`,
 * `669-891-847-00000`. Every one of those is the same taxpayer, so they are all
 * accepted and normalised to one stored form — otherwise the same business ends
 * up looking like two, and report headers disagree.
 */

export class TinError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "TinError";
  }
}

export type ParsedTin = {
  /** Nine digits, formatted `999-999-999`. */
  tin: string;
  /** Branch code, padded to five digits. `00000` is the head office. */
  branchCode: string;
};

/** Digits only, grouped `999-999-999`. */
export function formatTin(digits: string): string {
  const groups = digits.match(/^(\d{3})(\d{3})(\d{3})$/);

  if (groups === null) {
    throw new TinError(`A TIN must be exactly nine digits, got "${digits}".`);
  }

  return `${groups[1]}-${groups[2]}-${groups[3]}`;
}

/**
 * Parses any of the accepted TIN spellings.
 *
 * A branch code may be 3 or 5 digits as written; it is stored padded to 5.
 */
export function parseTin(value: string): ParsedTin {
  const digits = value.replace(/[\s-]/g, "");

  if (!/^\d+$/.test(digits)) {
    throw new TinError(
      `A TIN may contain only digits, spaces and dashes, got "${value}".`,
    );
  }

  if (digits.length === 9) {
    return { tin: formatTin(digits), branchCode: "00000" };
  }

  if (digits.length === 12 || digits.length === 14) {
    const branch = digits.slice(9);

    return {
      tin: formatTin(digits.slice(0, 9)),
      branchCode: branch.padStart(5, "0"),
    };
  }

  throw new TinError(
    `A TIN must be 9 digits, optionally followed by a 3- or 5-digit branch code, got ${digits.length} digits.`,
  );
}

/** The full TIN as it appears on a BIR form: `999-999-999-00000`. */
export function fullTin({ tin, branchCode }: ParsedTin): string {
  return `${tin}-${branchCode}`;
}
