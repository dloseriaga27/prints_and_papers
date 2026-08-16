"use client";

import { useActionState } from "react";
import { useFormStatus } from "react-dom";
import Link from "next/link";
import { AlertCircle, LoaderCircle } from "lucide-react";

import type { InventoryFormState } from "./actions";

import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button, buttonVariants } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { UNIT_LABELS } from "@/lib/inventory/labels";
import { cn } from "@/lib/utils";

const INITIAL_STATE: InventoryFormState = {};

const selectClass =
  "flex h-10 w-full rounded-field border border-input bg-transparent px-3 py-1 text-sm shadow-xs outline-none focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50";

const UNITS = [
  "PIECE",
  "SHEET",
  "ROLL",
  "METER",
  "SQUARE_METER",
  "SQUARE_FOOT",
  "LITER",
  "KILOGRAM",
  "BOX",
] as const;

export type MaterialFormValues = {
  sku: string;
  name: string;
  description: string;
  category: string;
  unit: string;
  costPerUnit: string;
  reorderLevel: string;
  isActive: boolean;
};

export const EMPTY_MATERIAL: MaterialFormValues = {
  sku: "",
  name: "",
  description: "",
  category: "",
  unit: "PIECE",
  costPerUnit: "",
  reorderLevel: "0",
  isActive: true,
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

function FieldError({
  name,
  errors,
}: {
  name: string;
  errors: Record<string, string[] | undefined> | undefined;
}) {
  const messages = errors?.[name];

  if (!messages) {
    return null;
  }

  return <p className="text-xs text-destructive">{messages.join(" ")}</p>;
}

/**
 * Create/edit form for a material.
 *
 * Opening stock appears only when creating, and it is not a "current stock"
 * box: it is recorded as an INITIAL_STOCK movement, so the very first number
 * already has a ledger entry explaining it. Editing a material never moves
 * stock — that is what the movement form is for.
 */
export function MaterialForm({
  action,
  values,
  submitLabel,
  cancelHref,
  includeOpeningStock,
}: {
  action: (
    state: InventoryFormState,
    formData: FormData,
  ) => Promise<InventoryFormState>;
  values: MaterialFormValues;
  submitLabel: string;
  cancelHref: string;
  includeOpeningStock: boolean;
}) {
  const [state, formAction] = useActionState(action, INITIAL_STATE);

  return (
    <form action={formAction} className="space-y-6" noValidate>
      {state.error ? (
        <Alert variant="destructive" role="alert">
          <AlertCircle aria-hidden="true" />
          <AlertDescription>{state.error}</AlertDescription>
        </Alert>
      ) : null}

      <div className="grid gap-4 sm:grid-cols-2">
        <div className="space-y-2">
          <Label htmlFor="sku">
            SKU
            <span className="text-destructive" aria-hidden="true">
              {" "}
              *
            </span>
          </Label>
          <Input
            id="sku"
            name="sku"
            defaultValue={values.sku}
            placeholder="TARP-ROLL"
            aria-invalid={state.fieldErrors?.["sku"] ? true : undefined}
          />
          <FieldError name="sku" errors={state.fieldErrors} />
        </div>

        <div className="space-y-2">
          <Label htmlFor="name">
            Name
            <span className="text-destructive" aria-hidden="true">
              {" "}
              *
            </span>
          </Label>
          <Input
            id="name"
            name="name"
            defaultValue={values.name}
            placeholder="Tarpaulin roll"
            aria-invalid={state.fieldErrors?.["name"] ? true : undefined}
          />
          <FieldError name="name" errors={state.fieldErrors} />
        </div>

        <div className="space-y-2 sm:col-span-2">
          <Label htmlFor="description">Description</Label>
          <textarea
            id="description"
            name="description"
            rows={2}
            defaultValue={values.description}
            className={cn(selectClass, "h-auto py-2")}
          />
        </div>

        <div className="space-y-2">
          <Label htmlFor="category">Category</Label>
          <Input
            id="category"
            name="category"
            defaultValue={values.category}
            placeholder="Vinyl"
          />
        </div>

        <div className="space-y-2">
          <Label htmlFor="unit">Unit</Label>
          <select
            id="unit"
            name="unit"
            className={selectClass}
            defaultValue={values.unit}
          >
            {UNITS.map((unit) => (
              <option key={unit} value={unit}>
                {UNIT_LABELS[unit] ?? unit}
              </option>
            ))}
          </select>
        </div>

        <div className="space-y-2">
          <Label htmlFor="costPerUnit">
            Cost per unit (₱)
            <span className="text-destructive" aria-hidden="true">
              {" "}
              *
            </span>
          </Label>
          <Input
            id="costPerUnit"
            name="costPerUnit"
            inputMode="decimal"
            defaultValue={values.costPerUnit}
            aria-invalid={state.fieldErrors?.["costPerUnit"] ? true : undefined}
          />
          <p className="text-xs text-muted-foreground">
            The latest known cost. Past movements keep the cost they were
            recorded at.
          </p>
          <FieldError name="costPerUnit" errors={state.fieldErrors} />
        </div>

        <div className="space-y-2">
          <Label htmlFor="reorderLevel">Reorder level</Label>
          <Input
            id="reorderLevel"
            name="reorderLevel"
            inputMode="decimal"
            defaultValue={values.reorderLevel}
          />
          <p className="text-xs text-muted-foreground">
            Stock at or below this is flagged. Zero means not tracked.
          </p>
          <FieldError name="reorderLevel" errors={state.fieldErrors} />
        </div>

        {includeOpeningStock ? (
          <div className="space-y-2">
            <Label htmlFor="openingStock">Opening stock</Label>
            <Input
              id="openingStock"
              name="openingStock"
              inputMode="decimal"
              placeholder="0"
            />
            <p className="text-xs text-muted-foreground">
              Recorded as an opening-stock movement, not as a bare number.
            </p>
            <FieldError name="openingStock" errors={state.fieldErrors} />
          </div>
        ) : null}
      </div>

      <label className="flex items-center gap-2 text-sm">
        <input
          type="checkbox"
          name="isActive"
          defaultChecked={values.isActive}
          className="size-4"
        />
        Active — in use
      </label>

      <div className="flex items-center gap-3">
        <SubmitButton label={submitLabel} />
        <Link href={cancelHref} className={buttonVariants({ variant: "ghost" })}>
          Cancel
        </Link>
      </div>
    </form>
  );
}
