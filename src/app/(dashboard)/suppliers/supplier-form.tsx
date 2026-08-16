"use client";

import { useActionState } from "react";
import { useFormStatus } from "react-dom";
import Link from "next/link";
import { AlertCircle, LoaderCircle } from "lucide-react";

import type { SupplierFormState } from "./actions";

import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button, buttonVariants } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { cn } from "@/lib/utils";

const INITIAL_STATE: SupplierFormState = {};

const textareaClass =
  "flex w-full rounded-field border border-input bg-transparent px-3 py-2 text-sm shadow-xs outline-none focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50";

export type SupplierFormValues = {
  companyName: string;
  contactPerson: string;
  email: string;
  phone: string;
  addressLine1: string;
  addressLine2: string;
  barangay: string;
  city: string;
  province: string;
  postalCode: string;
  tin: string;
  notes: string;
  isActive: boolean;
};

export const EMPTY_SUPPLIER: SupplierFormValues = {
  companyName: "",
  contactPerson: "",
  email: "",
  phone: "",
  addressLine1: "",
  addressLine2: "",
  barangay: "",
  city: "",
  province: "",
  postalCode: "",
  tin: "",
  notes: "",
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

function Field({
  name,
  label,
  value,
  errors,
  required,
  placeholder,
  hint,
  className,
}: {
  name: string;
  label: string;
  value: string;
  errors: Record<string, string[] | undefined> | undefined;
  required?: boolean;
  placeholder?: string;
  hint?: string;
  className?: string;
}) {
  const messages = errors?.[name];

  return (
    <div className={cn("space-y-2", className)}>
      <Label htmlFor={name}>
        {label}
        {required === true ? (
          <span className="text-destructive" aria-hidden="true"> *</span>
        ) : null}
      </Label>
      <Input
        id={name}
        name={name}
        defaultValue={value}
        placeholder={placeholder ?? ""}
        aria-invalid={messages ? true : undefined}
        aria-describedby={messages ? `${name}-error` : undefined}
      />
      {hint === undefined ? null : (
        <p className="text-xs text-muted-foreground">{hint}</p>
      )}
      {messages ? (
        <p id={`${name}-error`} className="text-xs text-destructive">
          {messages.join(" ")}
        </p>
      ) : null}
    </div>
  );
}

/**
 * Create/edit form for a supplier.
 *
 * The supplier code is not on this form: it is allocated server-side from the
 * same concurrency-safe sequence that issues customer codes and invoice
 * numbers, so two people adding a supplier at once cannot collide.
 */
export function SupplierForm({
  action,
  values,
  submitLabel,
  cancelHref,
}: {
  action: (
    state: SupplierFormState,
    formData: FormData,
  ) => Promise<SupplierFormState>;
  values: SupplierFormValues;
  submitLabel: string;
  cancelHref: string;
}) {
  const [state, formAction] = useActionState(action, INITIAL_STATE);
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
        <Field
          name="companyName"
          label="Company name"
          value={values.companyName}
          errors={errors}
          required
          placeholder="ABC Printing Supplies"
        />
        <Field
          name="contactPerson"
          label="Contact person"
          value={values.contactPerson}
          errors={errors}
        />
        <Field
          name="email"
          label="Email"
          value={values.email}
          errors={errors}
        />
        <Field name="phone" label="Phone" value={values.phone} errors={errors} />
        <Field
          name="tin"
          label="TIN"
          value={values.tin}
          errors={errors}
          placeholder="999-999-999"
          hint="Nine digits, optionally with a branch code."
        />
      </div>

      <fieldset className="space-y-4">
        <legend className="text-sm font-semibold">Address</legend>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field
            name="addressLine1"
            label="Address line 1"
            value={values.addressLine1}
            errors={errors}
            className="sm:col-span-2"
          />
          <Field
            name="addressLine2"
            label="Address line 2"
            value={values.addressLine2}
            errors={errors}
            className="sm:col-span-2"
          />
          <Field
            name="barangay"
            label="Barangay"
            value={values.barangay}
            errors={errors}
          />
          <Field name="city" label="City" value={values.city} errors={errors} />
          <Field
            name="province"
            label="Province"
            value={values.province}
            errors={errors}
          />
          <Field
            name="postalCode"
            label="Postal code"
            value={values.postalCode}
            errors={errors}
            placeholder="4501"
          />
        </div>
      </fieldset>

      <div className="space-y-2">
        <Label htmlFor="notes">Notes</Label>
        <textarea
          id="notes"
          name="notes"
          rows={3}
          defaultValue={values.notes}
          className={textareaClass}
        />
      </div>

      <label className="flex items-center gap-2 text-sm">
        <input
          type="checkbox"
          name="isActive"
          defaultChecked={values.isActive}
          className="size-4"
        />
        Active — can be ordered from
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
