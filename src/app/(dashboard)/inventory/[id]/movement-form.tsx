"use client";

import { useActionState, useState } from "react";
import { useFormStatus } from "react-dom";
import { AlertCircle, CheckCircle2, LoaderCircle } from "lucide-react";

import { recordMovementAction, type InventoryFormState } from "../actions";

import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

const INITIAL_STATE: InventoryFormState = {};

const selectClass =
  "flex h-10 w-full rounded-field border border-input bg-transparent px-3 py-1 text-sm shadow-xs outline-none focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50";

/**
 * Movement types offered in the UI, grouped by direction.
 *
 * REVERSAL is absent on purpose: a reversal is raised against a specific
 * movement from the ledger, never typed in freehand.
 */
const TYPES = [
  { value: "PURCHASE", label: "Purchase received", direction: "in" },
  { value: "RETURN", label: "Returned to stock", direction: "in" },
  { value: "TRANSFER_IN", label: "Transferred in", direction: "in" },
  { value: "PRODUCTION_USAGE", label: "Used in production", direction: "out" },
  { value: "DAMAGE", label: "Damaged", direction: "out" },
  { value: "WASTAGE", label: "Wastage", direction: "out" },
  { value: "TRANSFER_OUT", label: "Transferred out", direction: "out" },
  { value: "ADJUSTMENT", label: "Stocktake adjustment", direction: "either" },
] as const;

const REASON_REQUIRED = new Set(["ADJUSTMENT", "DAMAGE", "WASTAGE"]);

function SubmitButton() {
  const { pending } = useFormStatus();

  return (
    <Button type="submit" disabled={pending}>
      {pending ? (
        <>
          <LoaderCircle className="animate-spin" aria-hidden="true" />
          Recording...
        </>
      ) : (
        "Record movement"
      )}
    </Button>
  );
}

/**
 * Records a stock movement.
 *
 * The form asks for a **positive** amount and a type; it never offers a signed
 * quantity. Whether that lands as +5 or −5 is decided by the ledger from the
 * type, so a purchase cannot be entered as a deduction.
 */
export function MovementForm({
  materialId,
  unitLabel,
}: {
  materialId: string;
  unitLabel: string;
}) {
  const action = recordMovementAction.bind(null, materialId);
  const [state, formAction] = useActionState(action, INITIAL_STATE);
  const [type, setType] = useState<string>("PURCHASE");

  const selected = TYPES.find((entry) => entry.value === type);
  const isAdjustment = selected?.direction === "either";
  const needsReason = REASON_REQUIRED.has(type);
  const inbound = selected?.direction === "in";

  const errors = (field: string): string[] | undefined =>
    state.fieldErrors?.[field];

  /** Ties a field to its message, so a screen reader reads them together. */
  const describedBy = (field: string): string | undefined =>
    errors(field) ? `${field}-error` : undefined;

  return (
    <form action={formAction} className="space-y-4" noValidate>
      {state.error ? (
        <Alert variant="destructive" role="alert">
          <AlertCircle aria-hidden="true" />
          <AlertDescription>{state.error}</AlertDescription>
        </Alert>
      ) : null}

      {state.success ? (
        <Alert role="status">
          <CheckCircle2 aria-hidden="true" />
          <AlertDescription>{state.success}</AlertDescription>
        </Alert>
      ) : null}

      <div className="grid gap-4 sm:grid-cols-2">
        <div className="space-y-2">
          <Label htmlFor="type">What happened</Label>
          <select
            id="type"
            name="type"
            className={selectClass}
            value={type}
            onChange={(event) => {
              setType(event.target.value);
            }}
          >
            {TYPES.map((entry) => (
              <option key={entry.value} value={entry.value}>
                {entry.label}
              </option>
            ))}
          </select>
        </div>

        <div className="space-y-2">
          <Label htmlFor="amount">Amount ({unitLabel})</Label>
          <Input
            id="amount"
            name="amount"
            inputMode="decimal"
            required
            placeholder="0"
            aria-invalid={errors("amount") ? true : undefined}
            aria-describedby={describedBy("amount")}
          />
          <p className="text-xs text-muted-foreground">
            Always a positive number — the type decides which way stock moves.
          </p>
          {errors("amount") ? (
            <p id="amount-error" className="text-xs text-destructive">
              {errors("amount")?.join(" ")}
            </p>
          ) : null}
        </div>

        {isAdjustment ? (
          <div className="space-y-2">
            <Label htmlFor="direction">Direction</Label>
            <select
              id="direction"
              name="direction"
              className={selectClass}
              defaultValue="out"
            >
              <option value="out">Remove from stock</option>
              <option value="in">Add to stock</option>
            </select>
            {errors("direction") ? (
              <p id="direction-error" className="text-xs text-destructive">
                {errors("direction")?.join(" ")}
              </p>
            ) : null}
          </div>
        ) : (
          <input type="hidden" name="direction" value="" />
        )}

        {inbound ? (
          <div className="space-y-2">
            <Label htmlFor="unitCost">Unit cost (₱)</Label>
            <Input
              id="unitCost"
              name="unitCost"
              inputMode="decimal"
              aria-invalid={errors("unitCost") ? true : undefined}
              aria-describedby={describedBy("unitCost")}
            />
            <p className="text-xs text-muted-foreground">
              Optional. Stored on the movement, so consumption is valued at what
              it actually cost.
            </p>
            {errors("unitCost") ? (
              <p id="unitCost-error" className="text-xs text-destructive">
                {errors("unitCost")?.join(" ")}
              </p>
            ) : null}
          </div>
        ) : null}

        <div className="space-y-2 sm:col-span-2">
          <Label htmlFor="reason">
            Reason
            {needsReason ? (
              <span className="text-destructive" aria-hidden="true">
                {" "}
                *
              </span>
            ) : null}
          </Label>
          <Input
            id="reason"
            name="reason"
            placeholder={
              needsReason ? "Misprint, stocktake shortfall..." : "Optional"
            }
            aria-invalid={errors("reason") ? true : undefined}
            aria-describedby={describedBy("reason")}
          />
          {needsReason ? (
            <p className="text-xs text-muted-foreground">
              Required: stock leaving without an explanation is how shrinkage
              hides.
            </p>
          ) : null}
          {errors("reason") ? (
            <p id="reason-error" className="text-xs text-destructive">
              {errors("reason")?.join(" ")}
            </p>
          ) : null}
        </div>
      </div>

      <SubmitButton />
    </form>
  );
}
