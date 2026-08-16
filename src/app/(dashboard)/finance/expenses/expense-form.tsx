"use client";

import { useActionState, useState } from "react";
import { useFormStatus } from "react-dom";
import Link from "next/link";
import { AlertCircle, LoaderCircle } from "lucide-react";

import type { FinanceFormState } from "../actions";

import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button, buttonVariants } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { EXPENSE_CATEGORY_LABELS } from "@/lib/finance/labels";
import { cn } from "@/lib/utils";

const INITIAL_STATE: FinanceFormState = {};

const selectClass =
  "flex h-10 w-full rounded-field border border-input bg-transparent px-3 py-1 text-sm shadow-xs outline-none focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50";

const METHODS = [
  { value: "CASH", label: "Cash" },
  { value: "GCASH", label: "GCash" },
  { value: "MAYA", label: "Maya" },
  { value: "BANK_TRANSFER", label: "Bank transfer" },
  { value: "CARD", label: "Card" },
  { value: "OTHER", label: "Other" },
] as const;

const REFERENCE_SUGGESTED = new Set([
  "GCASH",
  "MAYA",
  "BANK_TRANSFER",
  "CARD",
]);

export type SupplierOption = { id: string; companyName: string };

export type ExpenseFormValues = {
  category: string;
  expenseDate: string;
  payee: string;
  amount: string;
  method: string;
  referenceNumber: string;
  description: string;
  supplierId: string;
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

  return (
    <p id={`${name}-error`} className="text-xs text-destructive">
      {messages.join(" ")}
    </p>
  );
}

/**
 * Create/edit form for an expense.
 *
 * There is no delete: an expense that was recorded and then vanished is a hole
 * in the books. A correction is an edit, and the audit record keeps the before
 * and after.
 */
export function ExpenseForm({
  action,
  values,
  suppliers,
  submitLabel,
  cancelHref,
}: {
  action: (
    state: FinanceFormState,
    formData: FormData,
  ) => Promise<FinanceFormState>;
  values: ExpenseFormValues;
  suppliers: SupplierOption[];
  submitLabel: string;
  cancelHref: string;
}) {
  const [state, formAction] = useActionState(action, INITIAL_STATE);
  const [method, setMethod] = useState(values.method);
  const errors = state.fieldErrors;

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
          <Label htmlFor="category">
            Category
            <span className="text-destructive" aria-hidden="true"> *</span>
          </Label>
          <select
            id="category"
            name="category"
            className={selectClass}
            defaultValue={values.category}
          >
            {Object.entries(EXPENSE_CATEGORY_LABELS).map(([value, label]) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </select>
          <p className="text-xs text-muted-foreground">
            A fixed list, so a year-on-year comparison is not guesswork.
          </p>
        </div>

        <div className="space-y-2">
          <Label htmlFor="expenseDate">
            Date
            <span className="text-destructive" aria-hidden="true"> *</span>
          </Label>
          <Input
            id="expenseDate"
            name="expenseDate"
            type="date"
            defaultValue={values.expenseDate}
            aria-invalid={errors?.["expenseDate"] ? true : undefined}
          />
          <p className="text-xs text-muted-foreground">
            The date the expense belongs to, not the day it was keyed in.
          </p>
          <FieldError name="expenseDate" errors={errors} />
        </div>

        <div className="space-y-2">
          <Label htmlFor="payee">
            Paid to
            <span className="text-destructive" aria-hidden="true"> *</span>
          </Label>
          <Input
            id="payee"
            name="payee"
            defaultValue={values.payee}
            placeholder="Albay Electric Cooperative"
            aria-invalid={errors?.["payee"] ? true : undefined}
          />
          <FieldError name="payee" errors={errors} />
        </div>

        <div className="space-y-2">
          <Label htmlFor="amount">
            Amount (₱)
            <span className="text-destructive" aria-hidden="true"> *</span>
          </Label>
          <Input
            id="amount"
            name="amount"
            inputMode="decimal"
            defaultValue={values.amount}
            aria-invalid={errors?.["amount"] ? true : undefined}
          />
          <FieldError name="amount" errors={errors} />
        </div>

        <div className="space-y-2">
          <Label htmlFor="method">Paid by</Label>
          <select
            id="method"
            name="method"
            className={selectClass}
            value={method}
            onChange={(event) => {
              setMethod(event.target.value);
            }}
          >
            {METHODS.map((entry) => (
              <option key={entry.value} value={entry.value}>
                {entry.label}
              </option>
            ))}
          </select>
        </div>

        <div className="space-y-2">
          <Label htmlFor="referenceNumber">Reference number</Label>
          <Input
            id="referenceNumber"
            name="referenceNumber"
            defaultValue={values.referenceNumber}
          />
          {REFERENCE_SUGGESTED.has(method) ? (
            <p className="text-xs text-muted-foreground">
              Worth recording, so this can be matched against the statement.
            </p>
          ) : null}
        </div>

        <div className="space-y-2">
          <Label htmlFor="supplierId">Supplier</Label>
          <select
            id="supplierId"
            name="supplierId"
            className={selectClass}
            defaultValue={values.supplierId}
          >
            <option value="">Not a supplier on file</option>
            {suppliers.map((supplier) => (
              <option key={supplier.id} value={supplier.id}>
                {supplier.companyName}
              </option>
            ))}
          </select>
          <p className="text-xs text-muted-foreground">
            Optional. Links the spend to a supplier already on file.
          </p>
        </div>

        <div className="space-y-2 sm:col-span-2">
          <Label htmlFor="description">Description</Label>
          <textarea
            id="description"
            name="description"
            rows={3}
            defaultValue={values.description}
            className={cn(selectClass, "h-auto py-2")}
          />
        </div>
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
