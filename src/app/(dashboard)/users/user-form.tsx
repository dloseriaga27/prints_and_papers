"use client";

import { useActionState } from "react";
import { useFormStatus } from "react-dom";
import Link from "next/link";
import { AlertCircle, LoaderCircle } from "lucide-react";

import type { UserFormState } from "./actions";

import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button, buttonVariants } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { MIN_PASSWORD_LENGTH } from "@/validations/user";

const INITIAL_STATE: UserFormState = {};

const selectClass =
  "flex h-10 w-full rounded-field border border-input bg-transparent px-3 py-1 text-sm shadow-xs outline-none focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50";

export type RoleOption = {
  id: string;
  name: string;
  description: string | null;
  permissionCount: number;
};

export type UserFormValues = {
  name: string;
  email: string;
  status: string;
  roleIds: string[];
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
 * Create/edit form for an account.
 *
 * Roles are checkboxes rather than a single select, because permissions are
 * additive: a designer who also covers the counter holds both roles, and
 * forcing a choice would mean inventing a combined role for every pairing.
 */
export function UserForm({
  action,
  values,
  roles,
  submitLabel,
  cancelHref,
  includePassword,
  isSelf,
}: {
  action: (state: UserFormState, formData: FormData) => Promise<UserFormState>;
  values: UserFormValues;
  roles: RoleOption[];
  submitLabel: string;
  cancelHref: string;
  includePassword: boolean;
  isSelf?: boolean;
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
        <div className="space-y-2">
          <Label htmlFor="name">
            Name
            <span className="text-destructive" aria-hidden="true"> *</span>
          </Label>
          <Input
            id="name"
            name="name"
            defaultValue={values.name}
            aria-invalid={errors?.["name"] ? true : undefined}
          />
          <FieldError name="name" errors={errors} />
        </div>

        <div className="space-y-2">
          <Label htmlFor="email">
            Email
            <span className="text-destructive" aria-hidden="true"> *</span>
          </Label>
          <Input
            id="email"
            name="email"
            type="email"
            defaultValue={values.email}
            aria-invalid={errors?.["email"] ? true : undefined}
          />
          <p className="text-xs text-muted-foreground">
            Used to sign in. Must be unique.
          </p>
          <FieldError name="email" errors={errors} />
        </div>

        <div className="space-y-2">
          <Label htmlFor="status">Status</Label>
          <select
            id="status"
            name="status"
            className={selectClass}
            defaultValue={values.status}
            disabled={isSelf === true}
          >
            <option value="ACTIVE">Active</option>
            <option value="INACTIVE">Inactive</option>
            <option value="SUSPENDED">Suspended</option>
          </select>
          <p className="text-xs text-muted-foreground">
            {isSelf === true
              ? "You cannot deactivate your own account."
              : "Only an active account can sign in. Accounts are deactivated, never deleted — the audit trail names them."}
          </p>
          {/* A disabled select posts nothing, so the value still has to reach
              the server for the account to keep its status. */}
          {isSelf === true ? (
            <input type="hidden" name="status" value={values.status} />
          ) : null}
          <FieldError name="status" errors={errors} />
        </div>

        {includePassword ? (
          <div className="space-y-2">
            <Label htmlFor="password">
              Password
              <span className="text-destructive" aria-hidden="true"> *</span>
            </Label>
            <Input
              id="password"
              name="password"
              type="password"
              autoComplete="new-password"
              aria-invalid={errors?.["password"] ? true : undefined}
            />
            <p className="text-xs text-muted-foreground">
              At least {MIN_PASSWORD_LENGTH} characters. Length matters more
              than symbols.
            </p>
            <FieldError name="password" errors={errors} />
          </div>
        ) : null}
      </div>

      <fieldset className="space-y-3">
        <legend className="text-sm font-semibold">Roles</legend>
        <p className="text-xs text-muted-foreground">
          Permissions are additive — someone who designs and also works the
          counter holds both roles. An account with no role can sign in and see
          nothing.
        </p>

        <FieldError name="roleIds" errors={errors} />

        <div className="grid gap-2 sm:grid-cols-2">
          {roles.map((role) => (
            <label
              key={role.id}
              className="flex items-start gap-2 rounded-field border p-3 text-sm"
            >
              <input
                type="checkbox"
                name="roleIds"
                value={role.id}
                defaultChecked={values.roleIds.includes(role.id)}
                className="mt-0.5 size-4"
              />
              <span className="min-w-0">
                <span className="block font-medium">{role.name}</span>
                <span className="block text-xs text-muted-foreground">
                  {role.description ?? `${role.permissionCount} permissions`}
                </span>
              </span>
            </label>
          ))}
        </div>
      </fieldset>

      <div className="flex items-center gap-3">
        <SubmitButton label={submitLabel} />
        <Link href={cancelHref} className={buttonVariants({ variant: "ghost" })}>
          Cancel
        </Link>
      </div>
    </form>
  );
}
