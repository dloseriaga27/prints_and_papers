"use client";

import { useActionState } from "react";
import { useFormStatus } from "react-dom";
import { AlertCircle, CheckCircle2, LoaderCircle } from "lucide-react";

import { changePriceAction, type ProductFormState } from "../actions";

import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

const INITIAL_STATE: ProductFormState = {};

function SubmitButton() {
  const { pending } = useFormStatus();

  return (
    <Button type="submit" variant="secondary" disabled={pending}>
      {pending ? (
        <>
          <LoaderCircle className="animate-spin" aria-hidden="true" />
          Applying...
        </>
      ) : (
        "Apply new price"
      )}
    </Button>
  );
}

/**
 * Changing a product's price.
 *
 * Framed as "this price applies from this date" rather than "edit the number",
 * because the previous price keeps its own range — a quote from last week is
 * still explicable, and anything already invoiced is untouched.
 */
export function PriceChangeForm({
  productId,
  currentPrice,
  unitLabel,
}: {
  productId: string;
  currentPrice: string | null;
  unitLabel: string;
}) {
  const action = changePriceAction.bind(null, productId);
  const [state, formAction] = useActionState(action, INITIAL_STATE);

  const errors = (field: string): string[] | undefined =>
    state.fieldErrors?.[field];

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
          <Label htmlFor="price">New price per {unitLabel} (₱)</Label>
          <Input
            id="price"
            name="price"
            inputMode="decimal"
            placeholder={currentPrice ?? "0.00"}
            required
            aria-invalid={errors("price") ? true : undefined}
          />
          <p className="text-xs text-muted-foreground">
            {currentPrice === null
              ? "No price is currently in force."
              : `Currently ₱${currentPrice}.`}
          </p>
          {errors("price") ? (
            <p className="text-xs text-destructive">
              {errors("price")?.join(" ")}
            </p>
          ) : null}
        </div>

        <div className="space-y-2">
          <Label htmlFor="effectiveFrom">Effective from</Label>
          <Input
            id="effectiveFrom"
            name="effectiveFrom"
            type="date"
            required
            aria-invalid={errors("effectiveFrom") ? true : undefined}
          />
          <p className="text-xs text-muted-foreground">
            Must be after the current price started.
          </p>
          {errors("effectiveFrom") ? (
            <p id="effectiveFrom-error" className="text-xs text-destructive">
              {errors("effectiveFrom")?.join(" ")}
            </p>
          ) : null}
        </div>

        <div className="space-y-2">
          <Label htmlFor="cost">New cost (₱)</Label>
          <Input id="cost" name="cost" inputMode="decimal" />
          {errors("cost") ? (
            <p className="text-xs text-destructive">
              {errors("cost")?.join(" ")}
            </p>
          ) : null}
        </div>

        <div className="space-y-2">
          <Label htmlFor="reason">Reason</Label>
          <Input
            id="reason"
            name="reason"
            placeholder="Supplier increase"
          />
          <p className="text-xs text-muted-foreground">
            Optional, kept with the price history.
          </p>
        </div>
      </div>

      <SubmitButton />
    </form>
  );
}
