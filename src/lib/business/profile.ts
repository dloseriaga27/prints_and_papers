import "server-only";

import { writeAuditLog } from "@/lib/audit/audit";
import { prisma } from "@/lib/db/prisma";
import { parseTin } from "@/lib/tax/tin";
import type {
  BusinessProfileInput,
  InvoiceRangeInput,
} from "@/validations/business";

/**
 * Business profile writes.
 *
 * The profile and its audit record commit together: a change to the name or TIN
 * that appears on every invoice must never be untraceable, and an audit entry
 * for a change that rolled back would be a lie.
 */
export async function saveBusinessProfile(
  input: BusinessProfileInput,
  userId: string,
): Promise<{ id: string }> {
  // Accepts `669891847`, `669-891-847` or `669-891-847-00000` and stores one
  // normalised form, so report headers cannot disagree with each other.
  const { tin, branchCode } = parseTin(input.tin);

  const data = {
    registeredName: input.registeredName,
    tradeName: input.tradeName ?? null,
    tin,
    branchCode,
    rdoCode: input.rdoCode ?? null,
    addressLine1: input.addressLine1,
    addressLine2: input.addressLine2 ?? null,
    barangay: input.barangay ?? null,
    city: input.city,
    province: input.province ?? null,
    postalCode: input.postalCode ?? null,
    contactPhone: input.contactPhone ?? null,
    contactEmail: input.contactEmail ?? null,
  };

  return prisma.$transaction(async (tx) => {
    const existing = await tx.businessProfile.findFirst();

    const saved =
      existing === null
        ? await tx.businessProfile.create({ data })
        : await tx.businessProfile.update({
            where: { id: existing.id },
            data,
          });

    await writeAuditLog(tx, {
      action: "BUSINESS_PROFILE_CHANGED",
      entityType: "BusinessProfile",
      entityId: saved.id,
      userId,
      oldValues: existing ?? undefined,
      newValues: saved,
    });

    return { id: saved.id };
  });
}

/**
 * Records the Authority to Print booklet range for sales invoices.
 *
 * `nextNumber` is set to the start of the range, because with pre-printed
 * booklets the first invoice issued is the first serial on the paper. This is
 * the one place `nextNumber` is written directly rather than incremented, so it
 * refuses to move backwards over serials already issued — that would re-issue a
 * number that is already on a customer's copy.
 */
export async function recordInvoiceRange(
  input: InvoiceRangeInput,
  userId: string,
): Promise<{ nextNumber: number }> {
  return prisma.$transaction(async (tx) => {
    const existing = await tx.documentSequence.findUnique({
      where: { documentType: "SALES_INVOICE" },
      select: {
        id: true,
        nextNumber: true,
        atpNumber: true,
        rangeStart: true,
        rangeEnd: true,
      },
    });

    if (existing === null) {
      throw new Error("No SALES_INVOICE sequence is configured. Run the seed.");
    }

    // Only advance to the range start when nothing has been issued beyond it.
    const nextNumber = Math.max(existing.nextNumber, input.rangeStart);

    const saved = await tx.documentSequence.update({
      where: { id: existing.id },
      data: {
        atpNumber: input.atpNumber,
        atpIssuedAt: input.atpIssuedAt ?? null,
        rangeStart: input.rangeStart,
        rangeEnd: input.rangeEnd,
        nextNumber,
      },
      select: {
        nextNumber: true,
        atpNumber: true,
        rangeStart: true,
        rangeEnd: true,
      },
    });

    await writeAuditLog(tx, {
      action: "DOCUMENT_SEQUENCE_CHANGED",
      entityType: "DocumentSequence",
      entityId: existing.id,
      userId,
      oldValues: existing,
      newValues: saved,
    });

    return { nextNumber: saved.nextNumber };
  });
}
