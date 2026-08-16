import { describe, expect, it } from "vitest";

import {
  InventoryMovementType,
  MaterialUnit,
} from "@/generated/prisma/enums";
import { MATERIAL_UNITS, MOVEMENT_TYPES } from "@/validations/material";

import { MOVEMENT_LABELS, UNIT_LABELS, unitLabel } from "./labels";

/**
 * The label records are typed `Record<MaterialUnit, string>`, so a *missing*
 * label is already a compile error. What the compiler cannot check is the other
 * direction: the plain string arrays the forms and Zod schemas are built from.
 * Adding a unit to the schema without adding it to `MATERIAL_UNITS` would leave
 * a valid database value that no form can produce and no schema will accept.
 */

describe("labels cover the schema enums", () => {
  it("labels every material unit", () => {
    for (const unit of Object.values(MaterialUnit)) {
      expect(UNIT_LABELS[unit]).toBeTruthy();
    }
  });

  it("labels every movement type", () => {
    for (const type of Object.values(InventoryMovementType)) {
      expect(MOVEMENT_LABELS[type]).toBeTruthy();
    }
  });
});

describe("validation option lists match the schema enums", () => {
  it("offers every material unit", () => {
    expect([...MATERIAL_UNITS].sort()).toEqual(
      Object.values(MaterialUnit).sort(),
    );
  });

  it("offers every movement type a person can raise by hand", () => {
    // SALE and PRODUCTION_USAGE-by-order are raised by other modules, and a
    // REVERSAL is always raised against an existing row — never typed in.
    const machineOnly = new Set(["INITIAL_STOCK", "SALE", "REVERSAL"]);
    const expected = Object.values(InventoryMovementType).filter(
      (type) => !machineOnly.has(type),
    );

    expect([...MOVEMENT_TYPES].sort()).toEqual(expected.sort());
  });
});

describe("unitLabel", () => {
  it("reads a known unit", () => {
    expect(unitLabel("SQUARE_FOOT")).toBe("sq.ft.");
  });

  it("falls back to the raw value rather than showing nothing", () => {
    expect(unitLabel("NOT_A_UNIT")).toBe("NOT_A_UNIT");
  });
});
