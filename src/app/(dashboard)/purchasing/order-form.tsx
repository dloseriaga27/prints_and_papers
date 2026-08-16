"use client";

import { useActionState, useState } from "react";
import { useFormStatus } from "react-dom";
import Link from "next/link";
import { AlertCircle, LoaderCircle, Plus, X } from "lucide-react";

import type { PurchasingFormState } from "./actions";

import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button, buttonVariants } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { unitLabel } from "@/lib/inventory/labels";

const INITIAL_STATE: PurchasingFormState = {};

const selectClass =
  "flex h-10 w-full rounded-field border border-input bg-transparent px-3 py-1 text-sm shadow-xs outline-none focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50";

export type MaterialOption = {
  id: string;
  sku: string;
  name: string;
  unit: string;
  /** Latest known cost, used to prefill a new line. */
  costPerUnit: string;
};

export type SupplierOption = {
  id: string;
  supplierCode: string;
  companyName: string;
};

export type OrderLineValues = {
  materialId: string;
  quantity: string;
  unitCost: string;
};

export type OrderFormValues = {
  supplierId: string;
  orderDate: string;
  expectedDate: string;
  notes: string;
  items: OrderLineValues[];
};

export const EMPTY_LINE: OrderLineValues = {
  materialId: "",
  quantity: "",
  unitCost: "",
};

function SubmitButton({ label }: { label: string }) {
  const { pending } = useFormStatus();

  return (
    <Button type="submit" disabled={pending}>
      {pending ? (
        <>
          <LoaderCircle className="animate-spin" aria-hidden="true" />
          Saving...
        </>
      ) : (
        label
      )}
    </Button>
  );
}

/**
 * A rough line total for the person typing.
 *
 * Floating point, and deliberately so: this is a preview, never a stored value.
 * The authoritative arithmetic is `calculateOrderTotals` on the server, which
 * uses Decimal — this only has to be close enough to catch a typo.
 */
function previewTotal(quantity: string, unitCost: string): number {
  const q = Number.parseFloat(quantity);
  const c = Number.parseFloat(unitCost);

  return Number.isFinite(q) && Number.isFinite(c) ? q * c : 0;
}

function peso(value: number): string {
  return `₱${value.toLocaleString("en-PH", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

/**
 * Create/edit form for a purchase order.
 *
 * The lines are the form's only money input: quantity and unit cost. There is
 * no subtotal or total field, because the server computes both from the lines
 * and the schema rejects the keys outright — a browser cannot name its own
 * price for what it is buying.
 */
export function OrderForm({
  action,
  values,
  suppliers,
  materials,
  submitLabel,
  cancelHref,
}: {
  action: (
    state: PurchasingFormState,
    formData: FormData,
  ) => Promise<PurchasingFormState>;
  values: OrderFormValues;
  suppliers: SupplierOption[];
  materials: MaterialOption[];
  submitLabel: string;
  cancelHref: string;
}) {
  const [state, formAction] = useActionState(action, INITIAL_STATE);
  const [lines, setLines] = useState<OrderLineValues[]>(
    values.items.length === 0 ? [EMPTY_LINE] : values.items,
  );

  const errors = state.fieldErrors;
  const costOf = (materialId: string): string =>
    materials.find((material) => material.id === materialId)?.costPerUnit ?? "";
  const unitOf = (materialId: string): string => {
    const unit = materials.find((material) => material.id === materialId)?.unit;

    return unit === undefined ? "" : unitLabel(unit);
  };

  const update = (index: number, patch: Partial<OrderLineValues>): void => {
    setLines((current) =>
      current.map((line, position) =>
        position === index ? { ...line, ...patch } : line,
      ),
    );
  };

  const subtotal = lines.reduce(
    (total, line) => total + previewTotal(line.quantity, line.unitCost),
    0,
  );

  if (suppliers.length === 0) {
    return (
      <div className="space-y-4">
        <Alert role="status">
          <AlertCircle aria-hidden="true" />
          <AlertDescription>
            There are no active suppliers yet. Add one before raising a purchase
            order.
          </AlertDescription>
        </Alert>
        <Link href="/suppliers/new" className={buttonVariants()}>
          Add supplier
        </Link>
      </div>
    );
  }

  return (
    <form action={formAction} className="space-y-6" noValidate>
      {state.error ? (
        <Alert variant="destructive" role="alert">
          <AlertCircle aria-hidden="true" />
          <AlertDescription>{state.error}</AlertDescription>
        </Alert>
      ) : null}

      <div className="grid gap-4 sm:grid-cols-3">
        <div className="space-y-2">
          <Label htmlFor="supplierId">
            Supplier
            <span className="text-destructive" aria-hidden="true"> *</span>
          </Label>
          <select
            id="supplierId"
            name="supplierId"
            className={selectClass}
            defaultValue={values.supplierId}
            aria-invalid={errors?.["supplierId"] ? true : undefined}
          >
            <option value="">Choose a supplier</option>
            {suppliers.map((supplier) => (
              <option key={supplier.id} value={supplier.id}>
                {supplier.companyName}
              </option>
            ))}
          </select>
          {errors?.["supplierId"] ? (
            <p id="supplierId-error" className="text-xs text-destructive">
              {errors["supplierId"].join(" ")}
            </p>
          ) : null}
        </div>

        <div className="space-y-2">
          <Label htmlFor="orderDate">
            Order date
            <span className="text-destructive" aria-hidden="true"> *</span>
          </Label>
          <Input
            id="orderDate"
            name="orderDate"
            type="date"
            defaultValue={values.orderDate}
            aria-invalid={errors?.["orderDate"] ? true : undefined}
          />
          {errors?.["orderDate"] ? (
            <p id="orderDate-error" className="text-xs text-destructive">
              {errors["orderDate"].join(" ")}
            </p>
          ) : null}
        </div>

        <div className="space-y-2">
          <Label htmlFor="expectedDate">Expected delivery</Label>
          <Input
            id="expectedDate"
            name="expectedDate"
            type="date"
            defaultValue={values.expectedDate}
            aria-invalid={errors?.["expectedDate"] ? true : undefined}
          />
          {errors?.["expectedDate"] ? (
            <p id="expectedDate-error" className="text-xs text-destructive">
              {errors["expectedDate"].join(" ")}
            </p>
          ) : null}
        </div>
      </div>

      <fieldset className="space-y-3">
        <legend className="text-sm font-semibold">Materials</legend>

        {errors?.["items"] ? (
          <p id="items-error" className="text-xs text-destructive">
            {errors["items"].join(" ")}
          </p>
        ) : null}

        <div className="space-y-3">
          {lines.map((line, index) => (
            <div
              key={index}
              className="grid gap-3 rounded-card border p-3 sm:grid-cols-[minmax(0,2fr)_minmax(0,1fr)_minmax(0,1fr)_auto] sm:items-end"
            >
              <div className="space-y-1.5">
                <Label htmlFor={`items-${index}-material`} className="text-xs">
                  Material
                </Label>
                <select
                  id={`items-${index}-material`}
                  name={`items[${index}].materialId`}
                  className={selectClass}
                  value={line.materialId}
                  onChange={(event) => {
                    const materialId = event.target.value;

                    // Prefill the last known cost, but leave it editable —
                    // suppliers change their prices between orders.
                    update(index, {
                      materialId,
                      unitCost:
                        line.unitCost === "" ? costOf(materialId) : line.unitCost,
                    });
                  }}
                >
                  <option value="">Choose a material</option>
                  {materials.map((material) => (
                    <option key={material.id} value={material.id}>
                      {material.name} ({material.sku})
                    </option>
                  ))}
                </select>
              </div>

              <div className="space-y-1.5">
                <Label htmlFor={`items-${index}-quantity`} className="text-xs">
                  Quantity{" "}
                  {line.materialId === "" ? "" : `(${unitOf(line.materialId)})`}
                </Label>
                <Input
                  id={`items-${index}-quantity`}
                  name={`items[${index}].quantity`}
                  inputMode="decimal"
                  placeholder="0"
                  value={line.quantity}
                  onChange={(event) => {
                    update(index, { quantity: event.target.value });
                  }}
                />
              </div>

              <div className="space-y-1.5">
                <Label htmlFor={`items-${index}-cost`} className="text-xs">
                  Unit cost (₱)
                </Label>
                <Input
                  id={`items-${index}-cost`}
                  name={`items[${index}].unitCost`}
                  inputMode="decimal"
                  placeholder="0.00"
                  value={line.unitCost}
                  onChange={(event) => {
                    update(index, { unitCost: event.target.value });
                  }}
                />
              </div>

              <div className="flex items-center justify-between gap-3 sm:flex-col sm:items-end">
                <span className="text-sm font-medium tabular-nums whitespace-nowrap">
                  {peso(previewTotal(line.quantity, line.unitCost))}
                </span>
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  aria-label={`Remove line ${index + 1}`}
                  disabled={lines.length === 1}
                  onClick={() => {
                    setLines((current) =>
                      current.filter((_, position) => position !== index),
                    );
                  }}
                >
                  <X aria-hidden="true" />
                </Button>
              </div>
            </div>
          ))}
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3">
          <Button
            type="button"
            variant="secondary"
            size="sm"
            onClick={() => {
              setLines((current) => [...current, EMPTY_LINE]);
            }}
          >
            <Plus aria-hidden="true" />
            Add line
          </Button>

          <p className="text-sm text-muted-foreground">
            Estimated total{" "}
            <span className="font-semibold tabular-nums text-foreground">
              {peso(subtotal)}
            </span>{" "}
            — the server recalculates this when you save.
          </p>
        </div>
      </fieldset>

      <div className="space-y-2">
        <Label htmlFor="notes">Notes</Label>
        <textarea
          id="notes"
          name="notes"
          rows={3}
          defaultValue={values.notes}
          className="flex w-full rounded-field border border-input bg-transparent px-3 py-2 text-sm shadow-xs outline-none focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50"
        />
      </div>

      <div className="flex items-center gap-3">
        <SubmitButton label={submitLabel} />
        <Link href={cancelHref} className={buttonVariants({ variant: "ghost" })}>
          Cancel
        </Link>
      </div>
    </form>
  );
}
