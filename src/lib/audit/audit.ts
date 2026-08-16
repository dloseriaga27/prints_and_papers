import "server-only";

import { Prisma } from "@/generated/prisma/client";
import type { Db } from "@/lib/db/client-type";
import { prisma } from "@/lib/db/prisma";

import { redactSensitive } from "./redact";

/**
 * Audit log writer (PROJECT_SPEC.md §38, CLAUDE.md — "Audit").
 *
 * Takes a `Db`, so an audit event commits in the same transaction as the change
 * it describes: a rolled-back sale must not leave an audit record claiming it
 * happened, and a committed one must never lack its record.
 *
 * Every payload passes through `redactSensitive`, so no caller can write a
 * password hash or token into this table.
 */

export const AUDIT_ACTIONS = [
  "USER_SIGNED_IN",
  "USER_SIGN_IN_FAILED",
  "USER_CREATED",
  "USER_UPDATED",
  "USER_ROLES_CHANGED",
  "ROLE_CHANGED",
  "ROLE_PERMISSIONS_CHANGED",

  "BUSINESS_PROFILE_CHANGED",
  "TAX_SETTING_CHANGED",
  "TAX_PERIOD_STATUS_CHANGED",
  "DOCUMENT_SEQUENCE_CHANGED",
  "SETTING_CHANGED",

  "MATERIAL_CREATED",
  "MATERIAL_UPDATED",
  "CUSTOMER_CREATED",
  "CUSTOMER_UPDATED",
  "CUSTOMER_STATUS_CHANGED",

  "SUPPLIER_CREATED",
  "SUPPLIER_UPDATED",
  "PURCHASE_ORDER_CREATED",
  "PURCHASE_ORDER_UPDATED",
  "PURCHASE_ORDER_STATUS_CHANGED",
  "PURCHASE_ORDER_RECEIVED",
  "PURCHASE_ORDER_CANCELLED",

  "PRODUCT_CREATED",
  "PRODUCT_UPDATED",
  "PRICE_CHANGED",
  "CATEGORY_CHANGED",
  "INVENTORY_ADJUSTED",
  "ORDER_CREATED",
  "ORDER_UPDATED",
  "ORDER_STATUS_CHANGED",
  "ORDER_CANCELLED",
  "POS_SALE_COMPLETED",
  "PAYMENT_RECORDED",
  "PAYMENT_VOIDED",
  "INVOICE_VOIDED",
  "REFUND_ISSUED",
  "EXPENSE_CHANGED",
  "INTEGRATION_EVENT",
] as const;

export type AuditAction = (typeof AUDIT_ACTIONS)[number];

export type AuditEntry = {
  action: AuditAction;
  /** What was changed, e.g. `"TaxConfiguration"`. */
  entityType: string;
  entityId?: string | null;
  /** Null for system-initiated events. */
  userId?: string | null;
  oldValues?: unknown;
  newValues?: unknown;
  ipAddress?: string | null;
  userAgent?: string | null;
};

/**
 * Redacts a payload and shapes it for a nullable JSONB column.
 *
 * Prisma distinguishes SQL NULL (`Prisma.DbNull`) from the JSON value `null`;
 * a plain `null` is rejected outright. "Nothing was supplied" is SQL NULL.
 */
function toJsonColumn(
  value: unknown,
): Prisma.InputJsonValue | typeof Prisma.DbNull {
  if (value === undefined) {
    return Prisma.DbNull;
  }

  const redacted = redactSensitive(value);

  return redacted === null ? Prisma.DbNull : redacted;
}

export async function writeAuditLog(
  db: Db,
  entry: AuditEntry,
): Promise<void> {
  await db.auditLog.create({
    data: {
      action: entry.action,
      entityType: entry.entityType,
      entityId: entry.entityId ?? null,
      userId: entry.userId ?? null,
      oldValues: toJsonColumn(entry.oldValues),
      newValues: toJsonColumn(entry.newValues),
      ipAddress: entry.ipAddress ?? null,
      userAgent: entry.userAgent ?? null,
    },
  });
}

/**
 * Writes an audit record outside any transaction.
 *
 * For events that are not part of a database change — a sign-in, a failed
 * sign-in — where there is nothing to roll back.
 */
export async function recordAuditEvent(entry: AuditEntry): Promise<void> {
  await writeAuditLog(prisma, entry);
}
