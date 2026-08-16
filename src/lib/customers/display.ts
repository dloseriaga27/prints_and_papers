import type { CustomerType } from "@/generated/prisma/enums";

/**
 * How a customer is named and addressed on screen and on paper.
 *
 * Pure, because the same name has to be produced identically by a list, a
 * profile page and an invoice header — deriving it in three places is how those
 * drift apart.
 */

export type CustomerNameParts = {
  firstName?: string | null;
  lastName?: string | null;
  companyName?: string | null;
};

export type CustomerAddressParts = {
  addressLine1?: string | null;
  addressLine2?: string | null;
  barangay?: string | null;
  city?: string | null;
  province?: string | null;
  postalCode?: string | null;
};

/** Types that are an organisation rather than a person. */
const ORGANISATION_TYPES = new Set<CustomerType>([
  "BUSINESS",
  "GOVERNMENT",
  "MARKETPLACE",
]);

export function isOrganisation(type: CustomerType): boolean {
  return ORGANISATION_TYPES.has(type);
}

function clean(value: string | null | undefined): string | null {
  if (value === null || value === undefined) {
    return null;
  }

  const trimmed = value.trim();

  return trimmed === "" ? null : trimmed;
}

/** `"Juan Dela Cruz"` from its parts, or `null` when there is no person name. */
export function personName(parts: CustomerNameParts): string | null {
  const names = [clean(parts.firstName), clean(parts.lastName)].filter(
    (part): part is string => part !== null,
  );

  return names.length === 0 ? null : names.join(" ");
}

/**
 * The single name to show for a customer.
 *
 * A company name wins when present — that is what appears on the invoice. The
 * person's name is the fallback, and only if neither exists does this return the
 * placeholder, which the database's CHECK constraint should make unreachable.
 */
export function displayName(
  parts: CustomerNameParts,
  fallback = "Unnamed customer",
): string {
  return clean(parts.companyName) ?? personName(parts) ?? fallback;
}

/**
 * The secondary line under the display name: the person behind a company, or
 * the company behind a person. `null` when it would just repeat the name.
 */
export function secondaryName(
  parts: CustomerNameParts & { contactPerson?: string | null },
): string | null {
  const company = clean(parts.companyName);
  const person = personName(parts);

  if (company !== null) {
    return clean(parts.contactPerson) ?? person;
  }

  return null;
}

/** Address parts joined for one-line display. Empty string when unknown. */
export function formatAddress(parts: CustomerAddressParts): string {
  const cityAndPostal = [clean(parts.city), clean(parts.postalCode)]
    .filter((part): part is string => part !== null)
    .join(" ");

  return [
    clean(parts.addressLine1),
    clean(parts.addressLine2),
    clean(parts.barangay),
    cityAndPostal === "" ? null : cityAndPostal,
    clean(parts.province),
  ]
    .filter((part): part is string => part !== null)
    .join(", ");
}

/** Initials for an avatar. Falls back to the first letter of the name. */
export function initials(parts: CustomerNameParts): string {
  const company = clean(parts.companyName);

  if (company !== null) {
    const words = company.split(/\s+/).slice(0, 2);

    return words
      .map((word) => word[0] ?? "")
      .join("")
      .toUpperCase();
  }

  const first = clean(parts.firstName)?.[0] ?? "";
  const last = clean(parts.lastName)?.[0] ?? "";
  const both = `${first}${last}`.toUpperCase();

  return both === "" ? "?" : both;
}

export const CUSTOMER_TYPE_LABELS: Record<CustomerType, string> = {
  INDIVIDUAL: "Individual",
  BUSINESS: "Business",
  GOVERNMENT: "Government",
  WALK_IN: "Walk-in",
  ONLINE: "Online",
  MARKETPLACE: "Marketplace",
};
