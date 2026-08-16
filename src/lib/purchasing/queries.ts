import "server-only";

import { Prisma } from "@/generated/prisma/client";
import type { PurchaseOrderStatus } from "@/generated/prisma/enums";
import { prisma } from "@/lib/db/prisma";

/**
 * Purchasing reads.
 *
 * The supplier "balance" the spec asks for is deliberately absent: what a
 * supplier is owed depends on supplier payments, which do not exist yet. A
 * figure computed from ordered totals alone would look like an accounts-payable
 * balance and be wrong the moment anything is paid.
 */

// ---------------------------------------------------------------------------
// Suppliers
// ---------------------------------------------------------------------------

export type SupplierListParams = {
  search: string;
  active: boolean | null;
};

export function parseSupplierParams(
  raw: Record<string, string | string[] | undefined>,
): SupplierListParams {
  const value = (key: string): string | undefined => {
    const found = raw[key];

    return Array.isArray(found) ? found[0] : found;
  };

  const active = value("active");

  return {
    search: (value("q") ?? "").trim().slice(0, 100),
    active: active === "all" ? null : active === "false" ? false : true,
  };
}

export async function listSuppliers(params: SupplierListParams) {
  const where: Prisma.SupplierWhereInput = {};

  if (params.active !== null) {
    where.isActive = params.active;
  }

  if (params.search !== "") {
    const contains = { contains: params.search, mode: "insensitive" } as const;

    where.OR = [
      { supplierCode: contains },
      { companyName: contains },
      { contactPerson: contains },
      { email: contains },
      { phone: contains },
    ];
  }

  return prisma.supplier.findMany({
    where,
    orderBy: [{ companyName: "asc" }],
    select: {
      id: true,
      supplierCode: true,
      companyName: true,
      contactPerson: true,
      email: true,
      phone: true,
      city: true,
      isActive: true,
      _count: { select: { purchaseOrders: true } },
    },
  });
}

/** Active suppliers for a picker. Inactive ones cannot be ordered from. */
export async function listSupplierOptions() {
  return prisma.supplier.findMany({
    where: { isActive: true },
    orderBy: [{ companyName: "asc" }],
    select: { id: true, supplierCode: true, companyName: true },
  });
}

export async function getSupplier(id: string) {
  return prisma.supplier.findUnique({
    where: { id },
    include: {
      createdBy: { select: { name: true } },
      purchaseOrders: {
        orderBy: { orderDate: "desc" },
        take: 50,
        select: {
          id: true,
          poNumber: true,
          status: true,
          orderDate: true,
          expectedDate: true,
          total: true,
          _count: { select: { items: true } },
        },
      },
    },
  });
}

/**
 * What has been ordered from a supplier, excluding cancelled orders.
 *
 * This is purchase *history*, not a payable balance — see the module note.
 */
export async function supplierPurchaseTotal(
  id: string,
): Promise<Prisma.Decimal> {
  const total = await prisma.purchaseOrder.aggregate({
    where: { supplierId: id, status: { not: "CANCELLED" } },
    _sum: { total: true },
  });

  return total._sum.total ?? new Prisma.Decimal(0);
}

// ---------------------------------------------------------------------------
// Purchase orders
// ---------------------------------------------------------------------------

export const PURCHASE_ORDER_STATUSES = [
  "DRAFT",
  "ORDERED",
  "PARTIALLY_RECEIVED",
  "RECEIVED",
  "CANCELLED",
] as const satisfies readonly PurchaseOrderStatus[];

export type PurchaseOrderListParams = {
  search: string;
  status: PurchaseOrderStatus | null;
  supplierId: string | null;
  /** Only orders still expecting stock. */
  openOnly: boolean;
};

export function parsePurchaseOrderParams(
  raw: Record<string, string | string[] | undefined>,
): PurchaseOrderListParams {
  const value = (key: string): string | undefined => {
    const found = raw[key];

    return Array.isArray(found) ? found[0] : found;
  };

  const status = value("status");
  const supplierId = value("supplier");

  return {
    search: (value("q") ?? "").trim().slice(0, 100),
    status:
      status !== undefined &&
      (PURCHASE_ORDER_STATUSES as readonly string[]).includes(status)
        ? (status as PurchaseOrderStatus)
        : null,
    supplierId:
      supplierId !== undefined && supplierId !== "" ? supplierId : null,
    openOnly: value("open") === "1",
  };
}

export async function listPurchaseOrders(params: PurchaseOrderListParams) {
  const where: Prisma.PurchaseOrderWhereInput = {};

  if (params.status !== null) {
    where.status = params.status;
  } else if (params.openOnly) {
    where.status = { in: ["ORDERED", "PARTIALLY_RECEIVED"] };
  }

  if (params.supplierId !== null) {
    where.supplierId = params.supplierId;
  }

  if (params.search !== "") {
    const contains = { contains: params.search, mode: "insensitive" } as const;

    where.OR = [
      { poNumber: contains },
      { supplier: { companyName: contains } },
      { supplier: { supplierCode: contains } },
    ];
  }

  return prisma.purchaseOrder.findMany({
    where,
    orderBy: [{ orderDate: "desc" }, { poNumber: "desc" }],
    take: 200,
    select: {
      id: true,
      poNumber: true,
      status: true,
      orderDate: true,
      expectedDate: true,
      total: true,
      supplier: { select: { id: true, companyName: true } },
      _count: { select: { items: true } },
    },
  });
}

export async function getPurchaseOrder(id: string) {
  return prisma.purchaseOrder.findUnique({
    where: { id },
    include: {
      supplier: {
        select: {
          id: true,
          supplierCode: true,
          companyName: true,
          contactPerson: true,
          email: true,
          phone: true,
        },
      },
      createdBy: { select: { name: true } },
      items: {
        orderBy: { material: { name: "asc" } },
        include: {
          material: {
            select: { id: true, sku: true, name: true, unit: true },
          },
        },
      },
    },
  });
}

/** Orders still expecting stock. Drives the dashboard tile. */
export async function countOpenPurchaseOrders(): Promise<number> {
  return prisma.purchaseOrder.count({
    where: { status: { in: ["ORDERED", "PARTIALLY_RECEIVED"] } },
  });
}
