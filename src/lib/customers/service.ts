import "server-only";

import { writeAuditLog } from "@/lib/audit/audit";
import { prisma } from "@/lib/db/prisma";
import { issueDocumentNumber } from "@/lib/documents/numbering";
import { parseTin } from "@/lib/tax/tin";
import type {
  CustomerInput,
  CustomerStatusInput,
} from "@/validations/customer";

/**
 * Customer writes.
 *
 * Each one is a transaction that carries its own audit record, and the customer
 * code is allocated by the same concurrency-safe allocator used for documents —
 * two cashiers adding a customer at the same moment cannot produce the same
 * code.
 */

/** Maps validated input to columns, normalising the TIN and clearing blanks. */
function toColumns(input: CustomerInput) {
  const parsedTin = input.tin === undefined ? null : parseTin(input.tin);

  return {
    type: input.type,
    firstName: input.firstName ?? null,
    lastName: input.lastName ?? null,
    companyName: input.companyName ?? null,
    contactPerson: input.contactPerson ?? null,
    email: input.email ?? null,
    phone: input.phone ?? null,
    addressLine1: input.addressLine1 ?? null,
    addressLine2: input.addressLine2 ?? null,
    barangay: input.barangay ?? null,
    city: input.city ?? null,
    province: input.province ?? null,
    postalCode: input.postalCode ?? null,
    tin: parsedTin?.tin ?? null,
    branchCode: parsedTin?.branchCode ?? null,
    notes: input.notes ?? null,
    status: input.status,
  };
}

export async function createCustomer(
  input: CustomerInput,
  userId: string,
): Promise<{ id: string; customerCode: string }> {
  return prisma.$transaction(async (tx) => {
    const code = await issueDocumentNumber(tx, "CUSTOMER");

    const created = await tx.customer.create({
      data: {
        ...toColumns(input),
        customerCode: code.formatted,
        createdById: userId,
      },
      select: {
        id: true,
        customerCode: true,
        type: true,
        firstName: true,
        lastName: true,
        companyName: true,
        email: true,
        phone: true,
        status: true,
      },
    });

    await writeAuditLog(tx, {
      action: "CUSTOMER_CREATED",
      entityType: "Customer",
      entityId: created.id,
      userId,
      newValues: created,
    });

    return { id: created.id, customerCode: created.customerCode };
  });
}

export async function updateCustomer(
  id: string,
  input: CustomerInput,
  userId: string,
): Promise<{ id: string }> {
  return prisma.$transaction(async (tx) => {
    const existing = await tx.customer.findUnique({
      where: { id },
      select: {
        id: true,
        customerCode: true,
        type: true,
        firstName: true,
        lastName: true,
        companyName: true,
        contactPerson: true,
        email: true,
        phone: true,
        tin: true,
        status: true,
      },
    });

    if (existing === null) {
      throw new CustomerNotFoundError(id);
    }

    const updated = await tx.customer.update({
      where: { id },
      data: toColumns(input),
      select: {
        id: true,
        customerCode: true,
        type: true,
        firstName: true,
        lastName: true,
        companyName: true,
        contactPerson: true,
        email: true,
        phone: true,
        tin: true,
        status: true,
      },
    });

    await writeAuditLog(tx, {
      action: "CUSTOMER_UPDATED",
      entityType: "Customer",
      entityId: id,
      userId,
      oldValues: existing,
      newValues: updated,
    });

    return { id: updated.id };
  });
}

/**
 * Archives, deactivates or restores a customer.
 *
 * There is no delete. Orders and invoices point at customers, and removing one
 * would orphan financial records (CLAUDE.md — finalised records are never
 * silently deleted).
 */
export async function setCustomerStatus(
  { id, status }: CustomerStatusInput,
  userId: string,
): Promise<void> {
  await prisma.$transaction(async (tx) => {
    const existing = await tx.customer.findUnique({
      where: { id },
      select: { id: true, customerCode: true, status: true },
    });

    if (existing === null) {
      throw new CustomerNotFoundError(id);
    }

    if (existing.status === status) {
      return;
    }

    const updated = await tx.customer.update({
      where: { id },
      data: { status },
      select: { id: true, customerCode: true, status: true },
    });

    await writeAuditLog(tx, {
      action: "CUSTOMER_STATUS_CHANGED",
      entityType: "Customer",
      entityId: id,
      userId,
      oldValues: existing,
      newValues: updated,
    });
  });
}

export class CustomerNotFoundError extends Error {
  readonly customerId: string;

  constructor(customerId: string) {
    super(`No customer with id ${customerId}.`);
    this.name = "CustomerNotFoundError";
    this.customerId = customerId;
  }
}
