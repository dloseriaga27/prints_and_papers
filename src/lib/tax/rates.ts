import "server-only";

import type { TaxRateBasis, TaxRateKind } from "@/generated/prisma/enums";
import { writeAuditLog } from "@/lib/audit/audit";
import { prisma } from "@/lib/db/prisma";

import { supersedePatch } from "@/lib/effective";

import { TaxError } from "./errors";
import { formatDate } from "./periods";

/**
 * Changing a tax rate.
 *
 * A rate is never edited. The rate in force is *closed* on the day the new one
 * starts, and a new row begins — so a report for a past quarter still resolves
 * the rate that applied then. That is what makes the 3% → something else change
 * safe: last quarter's return does not silently change when this quarter's rate
 * does.
 *
 * The close and the insert happen in one transaction with the audit record, so
 * there is never a moment with two open rates or a change nobody can trace.
 */

export type TaxRateChange = {
  kind: TaxRateKind;
  basis: TaxRateBasis;
  /** Percent, e.g. "5" for 5%. */
  rate: string;
  /** First day the new rate applies. */
  effectiveFrom: Date;
  legalBasis?: string | undefined;
  notes?: string | undefined;
};

export async function changeTaxRate(
  change: TaxRateChange,
  userId: string,
): Promise<{ id: string }> {
  return prisma.$transaction(async (tx) => {
    // A locked period has been reviewed or filed. Back-dating a rate into one
    // would change a figure that has already been reported, which is exactly
    // what locking exists to prevent (PROJECT_SPEC.md §31).
    const locked = await tx.taxPeriod.findFirst({
      where: {
        status: "LOCKED",
        startDate: { lte: change.effectiveFrom },
        endDate: { gte: change.effectiveFrom },
      },
      select: { kind: true, year: true, sequence: true },
    });

    if (locked !== null) {
      throw new TaxError(
        "PERIOD_LOCKED",
        `${formatDate(change.effectiveFrom)} falls inside a locked ${locked.kind} period (${locked.year} #${locked.sequence}). Locked periods need an authorised adjustment, not a rate change.`,
        "effectiveFrom",
      );
    }

    const existing = await tx.taxRate.findMany({
      where: { kind: change.kind },
      orderBy: { effectiveFrom: "asc" },
      select: {
        id: true,
        rate: true,
        effectiveFrom: true,
        effectiveTo: true,
        legalBasis: true,
      },
    });

    // Closes the open-ended rate, and refuses if the new one would start at or
    // before it — that would leave two rates covering the same day.
    const patch = supersedePatch(existing, change.effectiveFrom);

    if (patch !== null) {
      await tx.taxRate.update({
        where: { id: patch.record.id },
        data: { effectiveTo: patch.effectiveTo },
      });
    }

    const created = await tx.taxRate.create({
      data: {
        kind: change.kind,
        basis: change.basis,
        rate: change.rate,
        effectiveFrom: change.effectiveFrom,
        effectiveTo: null,
        legalBasis: change.legalBasis ?? null,
        notes: change.notes ?? null,
      },
      select: {
        id: true,
        kind: true,
        rate: true,
        effectiveFrom: true,
        legalBasis: true,
      },
    });

    await writeAuditLog(tx, {
      action: "TAX_SETTING_CHANGED",
      entityType: "TaxRate",
      entityId: created.id,
      userId,
      oldValues: patch === null ? undefined : patch.record,
      newValues: created,
    });

    return { id: created.id };
  });
}
