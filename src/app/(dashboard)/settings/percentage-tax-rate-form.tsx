"use client";

import { useActionState } from "react";
import { useFormStatus } from "react-dom";
import { AlertCircle, CheckCircle2, LoaderCircle } from "lucide-react";

import { changePercentageTaxRate, type SettingsFormState } from "./actions";

import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

const INITIAL_STATE: SettingsFormState = {};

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
        "Apply new rate"
      )}
    </Button>
  );
}

/**
 * Changing the percentage tax rate.
 *
 * Deliberately framed as "from a date" rather than "edit the rate": the current
 * rate is closed on that date and a new one begins, so a report for an earlier
 * quarter still uses the rate that applied then.
 */
export function PercentageTaxRateForm({
  currentRate,
}: {
  currentRate: string | null;
}) {
  const [state, formAction] = useActionState(
    changePercentageTaxRate,
    INITIAL_STATE,
  );

  const rateErrors = state.fieldErrors?.["rate"];
  const dateErrors = state.fieldErrors?.["effectiveFrom"];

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
          <Label htmlFor="rate">New rate (%)</Label>
          <Input
            id="rate"
            name="rate"
            inputMode="decimal"
            placeholder={currentRate ?? "3"}
            required
            aria-invalid={rateErrors ? true : undefined}
            aria-describedby={rateErrors ? "rate-error" : "rate-hint"}
          />
          <p id="rate-hint" className="text-xs text-muted-foreground">
            {currentRate === null
              ? "No rate is currently in force."
              : `Currently ${currentRate}%.`}
          </p>
          {rateErrors ? (
            <p id="rate-error" className="text-xs text-destructive">
              {rateErrors.join(" ")}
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
            aria-invalid={dateErrors ? true : undefined}
            aria-describedby={
              dateErrors ? "effectiveFrom-error" : "effectiveFrom-hint"
            }
          />
          <p id="effectiveFrom-hint" className="text-xs text-muted-foreground">
            The first day the new rate applies. Must be after the current rate
            started.
          </p>
          {dateErrors ? (
            <p id="effectiveFrom-error" className="text-xs text-destructive">
              {dateErrors.join(" ")}
            </p>
          ) : null}
        </div>

        <div className="space-y-2 sm:col-span-2">
          <Label htmlFor="legalBasis">Legal basis</Label>
          <Input
            id="legalBasis"
            name="legalBasis"
            placeholder="NIRC Sec. 116"
          />
          <p className="text-xs text-muted-foreground">
            Optional. Recorded with the rate so a past return can be justified.
          </p>
        </div>
      </div>

      <SubmitButton />
    </form>
  );
}
