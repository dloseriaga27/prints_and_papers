import "server-only";

import { Prisma } from "@/generated/prisma/client";
import { prisma } from "@/lib/db/prisma";

/**
 * Inventory reads.
 *
 * Stock on hand is always `SUM(quantity)` over the ledger — there is no cached
 * balance column to drift out of step with the movements that produced it.
 * That is the same call made for product prices, and for the same reason.
 */

export type MaterialListItem = {
  id: string;
  sku: string;
  name: string;
  category: string | null;
  unit: string;
  costPerUnit: Prisma.Decimal;
  reorderLevel: Prisma.Decimal;
  isActive: boolean;
  stock: Prisma.Decimal;
};

export type MaterialListParams = {
  search: string;
  active: boolean | null;
  lowOnly: boolean;
};

export function parseMaterialParams(
  raw: Record<string, string | string[] | undefined>,
): MaterialListParams {
  const value = (key: string): string | undefined => {
    const found = raw[key];

    return Array.isArray(found) ? found[0] : found;
  };

  const active = value("active");

  return {
    search: (value("q") ?? "").trim().slice(0, 100),
    active: active === "all" ? null : active === "false" ? false : true,
    lowOnly: value("low") === "1",
  };
}

export async function listMaterials(
  params: MaterialListParams,
): Promise<MaterialListItem[]> {
  const where: Prisma.MaterialWhereInput = {};

  if (params.active !== null) {
    where.isActive = params.active;
  }

  if (params.search !== "") {
    const contains = { contains: params.search, mode: "insensitive" } as const;

    where.OR = [
      { sku: contains },
      { name: contains },
      { category: contains },
      { description: contains },
    ];
  }

  const [materials, totals] = await Promise.all([
    prisma.material.findMany({
      where,
      orderBy: [{ name: "asc" }],
      select: {
        id: true,
        sku: true,
        name: true,
        category: true,
        unit: true,
        costPerUnit: true,
        reorderLevel: true,
        isActive: true,
      },
    }),
    // One grouped query for every balance, rather than a query per material.
    prisma.inventoryMovement.groupBy({
      by: ["materialId"],
      _sum: { quantity: true },
      orderBy: { materialId: "asc" },
    }),
  ]);

  const balances = new Map(
    totals.map((row) => [row.materialId, row._sum.quantity ?? new Prisma.Decimal(0)]),
  );

  const rows: MaterialListItem[] = materials.map((material) => ({
    ...material,
    stock: balances.get(material.id) ?? new Prisma.Decimal(0),
  }));

  if (!params.lowOnly) {
    return rows;
  }

  return rows.filter(
    (row) =>
      row.reorderLevel.greaterThan(0) &&
      row.stock.lessThanOrEqualTo(row.reorderLevel),
  );
}

export async function getMaterial(id: string) {
  const material = await prisma.material.findUnique({
    where: { id },
    include: {
      createdBy: { select: { name: true } },
      movements: {
        orderBy: { createdAt: "desc" },
        take: 100,
        include: {
          createdBy: { select: { name: true } },
          reversedBy: { select: { id: true } },
        },
      },
    },
  });

  if (material === null) {
    return null;
  }

  const total = await prisma.inventoryMovement.aggregate({
    where: { materialId: id },
    _sum: { quantity: true },
  });

  return {
    ...material,
    stock: total._sum.quantity ?? new Prisma.Decimal(0),
  };
}

/** Materials at or below their reorder level. Drives the dashboard warning. */
export async function countLowStock(): Promise<number> {
  const materials = await prisma.material.findMany({
    where: { isActive: true, reorderLevel: { gt: 0 } },
    select: { id: true, reorderLevel: true },
  });

  if (materials.length === 0) {
    return 0;
  }

  const totals = await prisma.inventoryMovement.groupBy({
    by: ["materialId"],
    where: { materialId: { in: materials.map((row) => row.id) } },
    _sum: { quantity: true },
    orderBy: { materialId: "asc" },
  });

  const balances = new Map(
    totals.map((row) => [row.materialId, row._sum.quantity ?? new Prisma.Decimal(0)]),
  );

  return materials.filter((material) =>
    (balances.get(material.id) ?? new Prisma.Decimal(0)).lessThanOrEqualTo(
      material.reorderLevel,
    ),
  ).length;
}
