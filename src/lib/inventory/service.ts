import "server-only";

import { Prisma } from "@/generated/prisma/client";
import type {
  InventoryMovementType,
  MaterialUnit,
} from "@/generated/prisma/enums";
import { writeAuditLog } from "@/lib/audit/audit";
import type { Db } from "@/lib/db/client-type";
import { prisma } from "@/lib/db/prisma";

import {
  InventoryError,
  reversalQuantity,
  signedQuantity,
  type Direction,
} from "./movements";

/**
 * Stock writes.
 *
 * Every one of these runs inside a transaction that first takes a row lock on
 * the material. That lock is the whole point: reading the balance and then
 * inserting a movement is a read-modify-write, and without it two concurrent
 * sales can both see "5 in stock" and both take 4. The lock serialises
 * movements per material, so the second waits and then correctly fails.
 *
 * Nothing here ever updates or deletes a movement. Corrections are new rows.
 */

export class MaterialNotFoundError extends Error {
  constructor(materialId: string) {
    super(`No material with id ${materialId}.`);
    this.name = "MaterialNotFoundError";
  }
}

/**
 * Locks the material row and returns its current balance.
 *
 * `FOR UPDATE` has no Prisma query-builder equivalent, so this is raw — but it
 * is parameterised, and it is the only raw statement in the module.
 */
async function lockAndReadBalance(
  tx: Db,
  materialId: string,
): Promise<Prisma.Decimal> {
  const locked = await tx.$queryRaw<{ id: string }[]>`
    SELECT id FROM materials WHERE id = ${materialId} FOR UPDATE
  `;

  if (locked.length === 0) {
    throw new MaterialNotFoundError(materialId);
  }

  const total = await tx.inventoryMovement.aggregate({
    where: { materialId },
    _sum: { quantity: true },
  });

  return total._sum.quantity ?? new Prisma.Decimal(0);
}

export type RecordMovementInput = {
  materialId: string;
  type: InventoryMovementType;
  /** Always positive; the type decides the sign. */
  amount: string | number;
  direction?: Direction;
  reason?: string | undefined;
  unitCost?: string | number | undefined;
  referenceType?: string | undefined;
  referenceId?: string | undefined;
};

/**
 * Records one movement.
 *
 * Accepts a `Db`, so a sale can record its stock movement inside the same
 * transaction that creates the order — a rolled-back sale must not leave stock
 * deducted.
 */
export async function recordMovement(
  db: Db,
  input: RecordMovementInput,
  userId: string,
): Promise<{ id: string; balance: Prisma.Decimal }> {
  const balance = await lockAndReadBalance(db, input.materialId);

  // Throws before anything is written if the movement is not allowed.
  const quantity = signedQuantity(
    {
      type: input.type,
      amount: input.amount,
      ...(input.direction === undefined ? {} : { direction: input.direction }),
      reason: input.reason,
      unitCost: input.unitCost,
    },
    balance,
  );

  const movement = await db.inventoryMovement.create({
    data: {
      materialId: input.materialId,
      type: input.type,
      quantity,
      unitCost: input.unitCost ?? null,
      reason: input.reason ?? null,
      referenceType: input.referenceType ?? null,
      referenceId: input.referenceId ?? null,
      createdById: userId,
    },
    select: { id: true, type: true, quantity: true, reason: true },
  });

  await writeAuditLog(db, {
    action: "INVENTORY_ADJUSTED",
    entityType: "Material",
    entityId: input.materialId,
    userId,
    newValues: { ...movement, balanceBefore: balance.toFixed(4) },
  });

  return { id: movement.id, balance: balance.plus(quantity) };
}

/** Convenience wrapper for callers that are not already in a transaction. */
export async function recordMovementStandalone(
  input: RecordMovementInput,
  userId: string,
): Promise<{ id: string; balance: Prisma.Decimal }> {
  return prisma.$transaction((tx) => recordMovement(tx, input, userId));
}

/**
 * Reverses a movement by writing its mirror.
 *
 * The original row is untouched. A movement can only be reversed once, and a
 * reversal cannot itself be reversed — otherwise the ledger becomes a chain
 * nobody can read.
 */
export async function reverseMovement(
  movementId: string,
  reason: string,
  userId: string,
): Promise<{ id: string }> {
  return prisma.$transaction(async (tx) => {
    const original = await tx.inventoryMovement.findUnique({
      where: { id: movementId },
      select: {
        id: true,
        materialId: true,
        type: true,
        quantity: true,
        unitCost: true,
        reversedBy: { select: { id: true } },
      },
    });

    if (original === null) {
      throw new InventoryError(
        "INVALID_QUANTITY",
        "That movement no longer exists.",
      );
    }

    if (original.type === "REVERSAL") {
      throw new InventoryError(
        "CANNOT_REVERSE_REVERSAL",
        "A reversal cannot itself be reversed. Record a new movement instead.",
      );
    }

    if (original.reversedBy !== null) {
      throw new InventoryError(
        "ALREADY_REVERSED",
        "That movement has already been reversed.",
      );
    }

    const balance = await lockAndReadBalance(tx, original.materialId);
    const quantity = reversalQuantity(original, balance);

    const reversal = await tx.inventoryMovement.create({
      data: {
        materialId: original.materialId,
        type: "REVERSAL",
        quantity,
        unitCost: original.unitCost,
        reason,
        reversalOfId: original.id,
        createdById: userId,
      },
      select: { id: true, quantity: true },
    });

    await writeAuditLog(tx, {
      action: "INVENTORY_ADJUSTED",
      entityType: "Material",
      entityId: original.materialId,
      userId,
      oldValues: { reversed: original },
      newValues: { ...reversal, reason },
    });

    return { id: reversal.id };
  });
}

export type MaterialInput = {
  sku: string;
  name: string;
  description?: string | undefined;
  category?: string | undefined;
  unit: MaterialUnit;
  costPerUnit: string;
  reorderLevel: string;
  isActive: boolean;
  /** Optional opening stock, recorded as INITIAL_STOCK rather than a column. */
  openingStock?: string | undefined;
};

export async function createMaterial(
  input: MaterialInput,
  userId: string,
): Promise<{ id: string; sku: string }> {
  return prisma.$transaction(async (tx) => {
    const created = await tx.material.create({
      data: {
        sku: input.sku,
        name: input.name,
        description: input.description ?? null,
        category: input.category ?? null,
        unit: input.unit,
        costPerUnit: input.costPerUnit,
        reorderLevel: input.reorderLevel,
        isActive: input.isActive,
        createdById: userId,
      },
      select: { id: true, sku: true, name: true, unit: true },
    });

    await writeAuditLog(tx, {
      action: "MATERIAL_CREATED",
      entityType: "Material",
      entityId: created.id,
      userId,
      newValues: created,
    });

    // Opening stock is a ledger entry like any other, so the first number the
    // shop sees already has a movement explaining it.
    if (input.openingStock !== undefined && input.openingStock !== "") {
      const opening = new Prisma.Decimal(input.openingStock);

      if (opening.greaterThan(0)) {
        await recordMovement(
          tx,
          {
            materialId: created.id,
            type: "INITIAL_STOCK",
            amount: input.openingStock,
            unitCost: input.costPerUnit,
            reason: "Opening stock",
          },
          userId,
        );
      }
    }

    return { id: created.id, sku: created.sku };
  });
}

export async function updateMaterial(
  id: string,
  input: MaterialInput,
  userId: string,
): Promise<void> {
  await prisma.$transaction(async (tx) => {
    const existing = await tx.material.findUnique({
      where: { id },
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
    });

    if (existing === null) {
      throw new MaterialNotFoundError(id);
    }

    const updated = await tx.material.update({
      where: { id },
      data: {
        sku: input.sku,
        name: input.name,
        description: input.description ?? null,
        category: input.category ?? null,
        unit: input.unit,
        costPerUnit: input.costPerUnit,
        reorderLevel: input.reorderLevel,
        isActive: input.isActive,
      },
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
    });

    await writeAuditLog(tx, {
      action: "MATERIAL_UPDATED",
      entityType: "Material",
      entityId: id,
      userId,
      oldValues: existing,
      newValues: updated,
    });
  });
}
