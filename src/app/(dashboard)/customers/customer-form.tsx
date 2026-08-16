"use client";

import { useActionState, useState } from "react";
import { useFormStatus } from "react-dom";
import Link from "next/link";
import { AlertCircle, LoaderCircle } from "lucide-react";

import type { CustomerFormState } from "./actions";

import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button, buttonVariants } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { CUSTOMER_TYPE_LABELS } from "@/lib/customers/display";
import { cn } from "@/lib/utils";

const INITIAL_STATE: CustomerFormState = {};

export type CustomerFormValues = {
  type: string;
  firstName: string;
  lastName: string;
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
  status: string;
};

export const EMPTY_CUSTOMER: CustomerFormValues = {
  type: "INDIVIDUAL",
  firstName: "",
  lastName: "",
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
  status: "ACTIVE",
};

const ORGANISATION_TYPES = new Set(["BUSINESS", "GOVERNMENT", "MARKETPLACE"]);

/** Native select styled to match the Input component. */
const selectClass =
  "flex h-10 w-full rounded-field border border-input bg-transparent px-3 py-1 text-sm shadow-xs transition-[color,box-shadow] outline-none focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50 disabled:cursor-not-allowed disabled:opacity-50";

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
  values,
  errors,
  type = "text",
  required = false,
  hint,
  wide = false,
}: {
  name: keyof CustomerFormValues;
  label: string;
  values: CustomerFormValues;
  errors: Record<string, string[] | undefined> | undefined;
  type?: string;
  required?: boolean;
  hint?: string;
  wide?: boolean;
}) {
  const fieldErrors = errors?.[name];

  return (
    <div className={cn("space-y-2", wide && "sm:col-span-2")}>
      <Label htmlFor={name}>
        {label}
        {required ? (
          <span className="text-destructive" aria-hidden="true">
            {" "}
            *
          </span>
        ) : null}
      </Label>
      <Input
        id={name}
        name={name}
        type={type}
        defaultValue={values[name]}
        aria-invalid={fieldErrors ? true : undefined}
        aria-describedby={
          fieldErrors ? `${name}-error` : hint ? `${name}-hint` : undefined
        }
      />
      {hint && !fieldErrors ? (
        <p id={`${name}-hint`} className="text-xs text-muted-foreground">
          {hint}
        </p>
      ) : null}
      {fieldErrors ? (
        <p id={`${name}-error`} className="text-xs text-destructive">
          {fieldErrors.join(" ")}
        </p>
      ) : null}
    </div>
  );
}

/**
 * Create/edit form for a customer.
 *
 * The type selector changes which name fields are emphasised — a business is
 * identified by its company name, a person by theirs — but every field stays
 * submittable, because a sole proprietor legitimately has both. The server
 * re-validates the combination regardless.
 */
export function CustomerForm({
  action,
  values,
  submitLabel,
  cancelHref,
}: {
  action: (
    state: CustomerFormState,
    formData: FormData,
  ) => Promise<CustomerFormState>;
  values: CustomerFormValues;
  submitLabel: string;
  cancelHref: string;
}) {
  const [state, formAction] = useActionState(action, INITIAL_STATE);
  const [type, setType] = useState(values.type);

  const isOrganisation = ORGANISATION_TYPES.has(type);

  return (
    <form action={formAction} className="space-y-6" noValidate>
      {state.error ? (
        <Alert variant="destructive" role="alert">
          <AlertCircle aria-hidden="true" />
          <AlertDescription>{state.error}</AlertDescription>
        </Alert>
      ) : null}

      <section className="space-y-4">
        <h2 className="text-sm font-medium">Identity</h2>

        <div className="grid gap-4 sm:grid-cols-2">
          <div className="space-y-2">
            <Label htmlFor="type">
              Customer type
              <span className="text-destructive" aria-hidden="true">
                {" "}
                *
              </span>
            </Label>
            <select
              id="type"
              name="type"
              className={selectClass}
              value={type}
              onChange={(event) => {
                setType(event.target.value);
              }}
            >
              {Object.entries(CUSTOMER_TYPE_LABELS).map(([value, label]) => (
                <option key={value} value={value}>
                  {label}
                </option>
              ))}
            </select>
          </div>

          <div className="space-y-2">
            <Label htmlFor="status">Status</Label>
            <select
              id="status"
              name="status"
              className={selectClass}
              defaultValue={values.status}
            >
              <option value="ACTIVE">Active</option>
              <option value="INACTIVE">Inactive</option>
              <option value="ARCHIVED">Archived</option>
            </select>
          </div>

          {/*
            Every Field is keyed by its own name.

            Without keys React matches these by position, so switching the type
            hands the *first* branch's input over to the first field of the
            other branch — a typed first name silently reappears as the company
            name, and can be saved that way. Keyed, `companyName` correctly
            keeps its value across the switch (it exists in both branches) while
            the fields that no longer apply are unmounted and cleared.
          */}
          {isOrganisation ? (
            <>
              <Field
                key="companyName"
                name="companyName"
                label="Company name"
                values={values}
                errors={state.fieldErrors}
                required
                wide
              />
              <Field
                key="contactPerson"
                name="contactPerson"
                label="Contact person"
                values={values}
                errors={state.fieldErrors}
                wide
              />
            </>
          ) : (
            <>
              <Field
                key="firstName"
                name="firstName"
                label="First name"
                values={values}
                errors={state.fieldErrors}
              />
              <Field
                key="lastName"
                name="lastName"
                label="Last name"
                values={values}
                errors={state.fieldErrors}
              />
              <Field
                key="companyName"
                name="companyName"
                label="Company name"
                values={values}
                errors={state.fieldErrors}
                hint="Optional — for a sole proprietor trading under a business name."
                wide
              />
            </>
          )}
        </div>
      </section>

      <section className="space-y-4">
        <h2 className="text-sm font-medium">Contact</h2>

        <div className="grid gap-4 sm:grid-cols-2">
          <Field
            name="email"
            label="Email"
            type="email"
            values={values}
            errors={state.fieldErrors}
          />
          <Field
            name="phone"
            label="Phone"
            type="tel"
            values={values}
            errors={state.fieldErrors}
          />
        </div>
      </section>

      <section className="space-y-4">
        <h2 className="text-sm font-medium">Address</h2>

        <div className="grid gap-4 sm:grid-cols-2">
          <Field
            name="addressLine1"
            label="Street address"
            values={values}
            errors={state.fieldErrors}
            wide
          />
          <Field
            name="addressLine2"
            label="Address line 2"
            values={values}
            errors={state.fieldErrors}
            wide
          />
          <Field
            name="barangay"
            label="Barangay"
            values={values}
            errors={state.fieldErrors}
          />
          <Field
            name="city"
            label="City or municipality"
            values={values}
            errors={state.fieldErrors}
          />
          <Field
            name="province"
            label="Province"
            values={values}
            errors={state.fieldErrors}
          />
          <Field
            name="postalCode"
            label="Postal code"
            values={values}
            errors={state.fieldErrors}
          />
        </div>
      </section>

      <section className="space-y-4">
        <h2 className="text-sm font-medium">Billing and notes</h2>

        <div className="grid gap-4 sm:grid-cols-2">
          <Field
            name="tin"
            label="TIN"
            values={values}
            errors={state.fieldErrors}
            hint="Needed when this customer requires an invoice in its own name."
          />

          <div className="space-y-2 sm:col-span-2">
            <Label htmlFor="notes">Notes</Label>
            <textarea
              id="notes"
              name="notes"
              rows={4}
              defaultValue={values.notes}
              className={cn(selectClass, "h-auto py-2")}
            />
          </div>
        </div>
      </section>

      <div className="flex items-center gap-3">
        <SubmitButton label={submitLabel} />
        <Link href={cancelHref} className={buttonVariants({ variant: "ghost" })}>
          Cancel
        </Link>
      </div>
    </form>
  );
}
