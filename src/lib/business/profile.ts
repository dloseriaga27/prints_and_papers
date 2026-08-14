import "server-only";

import { writeAuditLog } from "@/lib/audit/audit";
import { prisma } from "@/lib/db/prisma";
import { parseTin } from "@/lib/tax/tin";
import type { BusinessProfileInput } from "@/validations/business";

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
