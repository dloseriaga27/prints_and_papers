"use client";

import { useActionState, useState } from "react";
import { useFormStatus } from "react-dom";
import { AlertCircle, CheckCircle2, LoaderCircle } from "lucide-react";

import { changeSalesDocumentAction, type SettingsFormState } from "./actions";

import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  SALES_DOCUMENT_DESCRIPTIONS,
  SALES_DOCUMENT_LABELS,
} from "@/lib/documents/sales-document";

const INITIAL_STATE: SettingsFormState = {};

const selectClass =
  "flex h-10 w-full rounded-field border border-input bg-transparent px-3 py-1 text-sm shadow-xs outline-none focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50";

const OPTIONS = ["ACKNOWLEDGEMENT_RECEIPT", "SALES_INVOICE"] as const;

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
        "Apply from that date"
      )}
    </Button>
  );
}

/**
 * Switching what customers are given.
 *
 * Framed as "from a date", not "edit": the configuration in force is closed on
 * that date and a new one begins, so a past quarter still reports the document
 * that was genuinely issued then and the series it was numbered from.
 *
 * The description under the picker is not decoration. Choosing the
 * acknowledgement receipt means choosing a supplementary document, and the
 * screen has to keep saying so.
 */
export function SalesDocumentForm({ current }: { current: string | null }) {
  const [state, formAction] = useActionState(
    changeSalesDocumentAction,
    INITIAL_STATE,
  );
  const [choice, setChoice] = useState<string>(
    current === "SALES_INVOICE" ? "ACKNOWLEDGEMENT_RECEIPT" : "SALES_INVOICE",
  );

  const dateErrors = state.fieldErrors?.["effectiveFrom"];
  const description =
    (SALES_DOCUMENT_DESCRIPTIONS as Record<string, string>)[choice] ?? "";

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
          <Label htmlFor="salesDocument">Switch to</Label>
          <select
            id="salesDocument"
            name="salesDocument"
            className={selectClass}
            value={choice}
            onChange={(event) => {
              setChoice(event.target.value);
            }}
          >
            {OPTIONS.map((option) => (
              <option key={option} value={option}>
                {SALES_DOCUMENT_LABELS[option]}
              </option>
            ))}
          </select>
          <p className="text-xs text-muted-foreground">{description}</p>
        </div>

        {/*
          Ids are prefixed because the percentage-tax form on the same page also
          has an "effective from" field. Two elements with one id is not a
          styling detail — every `getElementById`, every label association and
          every `aria-describedby` would resolve to whichever came first.
        */}
        <div className="space-y-2">
          <Label htmlFor="salesDocumentFrom">Effective from</Label>
          <Input
            id="salesDocumentFrom"
            name="effectiveFrom"
            type="date"
            required
            aria-invalid={dateErrors ? true : undefined}
            aria-describedby={
              dateErrors ? "salesDocumentFrom-error" : "salesDocument-hint"
            }
          />
          <p id="salesDocument-hint" className="text-xs text-muted-foreground">
            The first day the new document applies. Must be after the current
            configuration started.
          </p>
          {dateErrors ? (
            <p id="salesDocumentFrom-error" className="text-xs text-destructive">
              {dateErrors.join(" ")}
            </p>
          ) : null}
        </div>

        <div className="space-y-2 sm:col-span-2">
          <Label htmlFor="salesDocumentNotes">Notes</Label>
          <Input
            id="salesDocumentNotes"
            name="notes"
            placeholder="Registered for BIR sales invoices"
          />
          <p className="text-xs text-muted-foreground">
            Optional. Recorded against the new configuration, so the reason for
            the change stays with it.
          </p>
        </div>
      </div>

      <SubmitButton />
    </form>
  );
}
