"use client";

import { useActionState } from "react";
import { useFormStatus } from "react-dom";
import { AlertCircle, CheckCircle2 } from "lucide-react";

import { resetPasswordAction, type UserFormState } from "../actions";

import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { MIN_PASSWORD_LENGTH } from "@/validations/user";

const INITIAL_STATE: UserFormState = {};

function SubmitButton() {
  const { pending } = useFormStatus();

  return (
    <Button type="submit" variant="secondary" disabled={pending}>
      {pending ? "Changing..." : "Change password"}
    </Button>
  );
}

/**
 * Sets a new password for an account.
 *
 * Its own form and its own audit row, separate from the profile edit: changing
 * someone's password is a different decision from correcting their name, and
 * burying it inside a general update would hide it in the trail.
 */
export function PasswordForm({ userId }: { userId: string }) {
  const [state, formAction] = useActionState(
    resetPasswordAction.bind(null, userId),
    INITIAL_STATE,
  );

  return (
    <form action={formAction} className="space-y-3" noValidate>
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

      <div className="space-y-2">
        <Label htmlFor="new-password">New password</Label>
        <Input
          id="new-password"
          name="password"
          type="password"
          autoComplete="new-password"
          aria-invalid={state.fieldErrors?.["password"] ? true : undefined}
        />
        <p className="text-xs text-muted-foreground">
          At least {MIN_PASSWORD_LENGTH} characters. The old password is not
          recoverable — it is a bcrypt hash, and this replaces it.
        </p>
        {state.fieldErrors?.["password"] ? (
          <p id="password-error" className="text-xs text-destructive">
            {state.fieldErrors["password"].join(" ")}
          </p>
        ) : null}
      </div>

      <SubmitButton />
    </form>
  );
}
