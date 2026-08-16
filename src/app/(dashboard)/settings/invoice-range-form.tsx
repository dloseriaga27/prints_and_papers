"use client";

import { useActionState } from "react";
import { useFormStatus } from "react-dom";
import { AlertCircle, CheckCircle2, LoaderCircle } from "lucide-react";

import { updateInvoiceRange, type SettingsFormState } from "./actions";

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
          Recording...
        </>
      ) : (
        "Record booklet range"
      )}
    </Button>
  );
}

/**
 * Records the Authority to Print range for BIR-printed invoice booklets.
 *
 * The serials already exist on paper; this tells the system which ones it is
 * allowed to use, so it consumes them in order and refuses to run past the end.
 */
export function InvoiceRangeForm({
  atpNumber,
  rangeStart,
  rangeEnd,
}: {
  atpNumber: string | null;
  rangeStart: number | null;
  rangeEnd: number | null;
}) {
  const [state, formAction] = useActionState(updateInvoiceRange, INITIAL_STATE);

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
          <Label htmlFor="atpNumber">Authority to Print number</Label>
          <Input
            id="atpNumber"
            name="atpNumber"
            defaultValue={atpNumber ?? ""}
            required
            aria-invalid={errors("atpNumber") ? true : undefined}
          />
          {errors("atpNumber") ? (
            <p className="text-xs text-destructive">
              {errors("atpNumber")?.join(" ")}
            </p>
          ) : null}
        </div>

        <div className="space-y-2">
          <Label htmlFor="atpIssuedAt">Date issued</Label>
          <Input id="atpIssuedAt" name="atpIssuedAt" type="date" />
        </div>

        <div className="space-y-2">
          <Label htmlFor="rangeStart">First serial</Label>
          <Input
            id="rangeStart"
            name="rangeStart"
            inputMode="numeric"
            defaultValue={rangeStart ?? ""}
            required
            aria-invalid={errors("rangeStart") ? true : undefined}
          />
          {errors("rangeStart") ? (
            <p className="text-xs text-destructive">
              {errors("rangeStart")?.join(" ")}
            </p>
          ) : null}
        </div>

        <div className="space-y-2">
          <Label htmlFor="rangeEnd">Last serial</Label>
          <Input
            id="rangeEnd"
            name="rangeEnd"
            inputMode="numeric"
            defaultValue={rangeEnd ?? ""}
            required
            aria-invalid={errors("rangeEnd") ? true : undefined}
          />
          {errors("rangeEnd") ? (
            <p className="text-xs text-destructive">
              {errors("rangeEnd")?.join(" ")}
            </p>
          ) : null}
        </div>
      </div>

      <p className="text-xs text-muted-foreground">
        Take these from the invoice booklets themselves. Numbering never moves
        backwards over a serial that has already been issued.
      </p>

      <SubmitButton />
    </form>
  );
}
