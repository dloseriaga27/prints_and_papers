import "server-only";

import type { SalesDocumentType } from "@/generated/prisma/enums";
import { writeAuditLog } from "@/lib/audit/audit";
import { prisma } from "@/lib/db/prisma";
import { supersedePatch } from "@/lib/effective";

import { TaxError } from "./errors";
import { formatDate } from "./periods";

/**
 * Changing which sales document the business issues.
 *
 * Like a tax rate, the configuration is never edited: the version in force is
 * *closed* on the day the new one starts and a new row begins, carrying every
 * other field forward. That is what makes the eventual switch from
 * acknowledgement receipts to BIR sales invoices safe — a report for a past
 * quarter still resolves the document that was genuinely issued then, and the
 * numbering series it came from.
 */

export type SalesDocumentChange = {
  salesDocument: SalesDocumentType;
  /** First day the new document applies. */
  effectiveFrom: Date;
  notes?: string | undefined;
};

export async function changeSalesDocument(
  change: SalesDocumentChange,
  userId: string,
): Promise<{ id: string }> {
  return prisma.$transaction(async (tx) => {
    // A locked period has been reviewed or filed. Back-dating a document change
    // into one would change what a filed return claims was issued.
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
        `${formatDate(change.effectiveFrom)} falls inside a locked ${locked.kind} period (${locked.year} #${locked.sequence}). Locked periods need an authorised adjustment, not a configuration change.`,
        "effectiveFrom",
      );
    }

    const existing = await tx.taxConfiguration.findMany({
      orderBy: { effectiveFrom: "asc" },
    });

    const current = existing.at(-1);

    if (current === undefined) {
      throw new TaxError(
        "NO_CONFIGURATION_IN_EFFECT",
        "There is no tax configuration to change. Configure the registration first.",
      );
    }

    if (current.salesDocument === change.salesDocument) {
      throw new TaxError(
        "NO_CHANGE",
        `${change.salesDocument === "SALES_INVOICE" ? "Sales invoices are" : "Acknowledgement receipts are"} already what this business issues.`,
        "salesDocument",
      );
    }

    // Closes the open-ended configuration, and refuses if the new one would
    // start at or before it — that would leave two covering the same day.
    const patch = supersedePatch(existing, change.effectiveFrom);

    if (patch !== null) {
      await tx.taxConfiguration.update({
        where: { id: patch.record.id },
        data: { effectiveTo: patch.effectiveTo },
      });
    }

    // Every other field is carried forward: this changes one thing, and a new
    // row that silently dropped the registration type or the invoice notice
    // would be a much bigger change than the one that was asked for.
    const created = await tx.taxConfiguration.create({
      data: {
        registrationType: current.registrationType,
        taxpayerType: current.taxpayerType,
        incomeTaxRegime: current.incomeTaxRegime,
        accountingPeriod: current.accountingPeriod,
        fiscalYearStartMonth: current.fiscalYearStartMonth,
        salesDocument: change.salesDocument,
        invoiceAuthorisation: current.invoiceAuthorisation,
        invoiceNotice: current.invoiceNotice,
        invoiceThreshold: current.invoiceThreshold,
        effectiveFrom: change.effectiveFrom,
        effectiveTo: null,
        notes: change.notes ?? null,
        createdById: userId,
      },
      select: {
        id: true,
        salesDocument: true,
        effectiveFrom: true,
        registrationType: true,
      },
    });

    await writeAuditLog(tx, {
      action: "TAX_SETTING_CHANGED",
      entityType: "TaxConfiguration",
      entityId: created.id,
      userId,
      oldValues: {
        salesDocument: current.salesDocument,
        effectiveFrom: current.effectiveFrom,
      },
      newValues: created,
    });

    return { id: created.id };
  });
}
