"use client";

import { useActionState } from "react";
import { useFormStatus } from "react-dom";
import { AlertCircle, CheckCircle2, LoaderCircle } from "lucide-react";

import { updateBusinessProfile, type SettingsFormState } from "./actions";

import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

const INITIAL_STATE: SettingsFormState = {};

export type BusinessProfileFormValues = {
  registeredName: string;
  tradeName: string;
  tin: string;
  rdoCode: string;
  addressLine1: string;
  addressLine2: string;
  barangay: string;
  city: string;
  province: string;
  postalCode: string;
  contactPhone: string;
  contactEmail: string;
};

type FieldConfig = {
  name: keyof BusinessProfileFormValues;
  label: string;
  required?: boolean;
  hint?: string;
  placeholder?: string;
  type?: "text" | "email" | "tel";
  /** Full width in the two-column grid. */
  wide?: boolean;
};

const FIELDS: FieldConfig[] = [
  {
    name: "registeredName",
    label: "Registered name",
    required: true,
    hint: "As registered with the BIR. This is what prints on invoices.",
    wide: true,
  },
  { name: "tradeName", label: "Trade name", hint: "Optional business or brand name." },
  {
    name: "tin",
    label: "TIN",
    required: true,
    placeholder: "999-999-999-00000",
    hint: "Nine digits, with or without the branch code.",
  },
  { name: "rdoCode", label: "RDO code", placeholder: "045" },
  { name: "addressLine1", label: "Street address", required: true, wide: true },
  { name: "addressLine2", label: "Address line 2", wide: true },
  { name: "barangay", label: "Barangay" },
  { name: "city", label: "City or municipality", required: true },
  { name: "province", label: "Province" },
  { name: "postalCode", label: "Postal code", placeholder: "6000" },
  { name: "contactPhone", label: "Contact number", type: "tel" },
  { name: "contactEmail", label: "Contact email", type: "email" },
];

function SubmitButton() {
  const { pending } = useFormStatus();

  return (
    <Button type="submit" disabled={pending}>
      {pending ? (
        <>
          <LoaderCircle className="animate-spin" aria-hidden="true" />
          Saving...
        </>
      ) : (
        "Save business profile"
      )}
    </Button>
  );
}

/**
 * The values are only *defaults* for the inputs. Everything is re-validated and
 * re-authorised in the Server Action — nothing here is trusted.
 */
export function BusinessProfileForm({
  values,
  isConfigured,
}: {
  values: BusinessProfileFormValues;
  isConfigured: boolean;
}) {
  const [state, formAction] = useActionState(
    updateBusinessProfile,
    INITIAL_STATE,
  );

  return (
    <form action={formAction} className="space-y-5" noValidate>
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

      {!isConfigured ? (
        <Alert role="status">
          <AlertCircle aria-hidden="true" />
          <AlertDescription>
            No business profile is saved yet. The name, TIN and address below are
            suggestions from the confirmed registration details — check them,
            complete the address, and save. An invoice cannot be issued until
            this is stored.
          </AlertDescription>
        </Alert>
      ) : null}

      <div className="grid gap-4 sm:grid-cols-2">
        {FIELDS.map((field) => {
          const errors = state.fieldErrors?.[field.name];
          const describedBy = [
            field.hint ? `${field.name}-hint` : null,
            errors ? `${field.name}-error` : null,
          ].filter((id): id is string => id !== null);

          return (
            <div
              key={field.name}
              className={field.wide ? "space-y-2 sm:col-span-2" : "space-y-2"}
            >
              <Label htmlFor={field.name}>
                {field.label}
                {field.required ? (
                  <span className="text-destructive" aria-hidden="true">
                    {" "}
                    *
                  </span>
                ) : null}
              </Label>

              <Input
                id={field.name}
                name={field.name}
                type={field.type ?? "text"}
                defaultValue={values[field.name]}
                placeholder={field.placeholder}
                required={field.required}
                aria-invalid={errors ? true : undefined}
                aria-describedby={
                  describedBy.length > 0 ? describedBy.join(" ") : undefined
                }
              />

              {field.hint ? (
                <p
                  id={`${field.name}-hint`}
                  className="text-xs text-muted-foreground"
                >
                  {field.hint}
                </p>
              ) : null}

              {errors ? (
                <p
                  id={`${field.name}-error`}
                  className="text-xs text-destructive"
                >
                  {errors.join(" ")}
                </p>
              ) : null}
            </div>
          );
        })}
      </div>

      <SubmitButton />
    </form>
  );
}
