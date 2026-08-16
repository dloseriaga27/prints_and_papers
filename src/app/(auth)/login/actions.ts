"use server";

import { AuthError } from "next-auth";
import { z } from "zod";

import { signIn, signOut } from "@/auth";

export type LoginState = {
  error?: string;
};

const loginSchema = z.object({
  email: z.email("Enter a valid email address."),
  password: z.string().min(1, "Enter your password."),
  callbackUrl: z.string().optional(),
});

/**
 * Only relative paths are accepted, so a crafted `callbackUrl` cannot bounce a
 * freshly authenticated user to an external site.
 */
function safeRedirectTarget(candidate: string | undefined): string {
  if (!candidate || !candidate.startsWith("/") || candidate.startsWith("//")) {
    return "/dashboard";
  }
  return candidate;
}

/**
 * The `code` a `CredentialsSignin` carried, if any.
 *
 * Read defensively: Auth.js wraps the thrown error, and where the code ends up
 * has moved between versions. Checking both the wrapped error's `code` and its
 * message means an upgrade degrades to the generic wording rather than to a
 * crash — and the E2E test covering the throttle would catch the degrade.
 */
function signInCode(error: AuthError): string | null {
  const wrapped: unknown = error.cause?.err ?? error;

  if (typeof wrapped !== "object" || wrapped === null) {
    return null;
  }

  const code = (wrapped as { code?: unknown }).code;

  if (typeof code === "string") {
    return code;
  }

  const message = (wrapped as { message?: unknown }).message;

  return typeof message === "string" ? message : null;
}

export async function login(
  _previousState: LoginState,
  formData: FormData,
): Promise<LoginState> {
  const parsed = loginSchema.safeParse({
    email: formData.get("email"),
    password: formData.get("password"),
    callbackUrl: formData.get("callbackUrl") ?? undefined,
  });

  if (!parsed.success) {
    // Deliberately generic — do not reveal which field failed or whether the
    // account exists.
    return { error: "Invalid email or password." };
  }

  try {
    await signIn("credentials", {
      email: parsed.data.email,
      password: parsed.data.password,
      redirectTo: safeRedirectTarget(parsed.data.callbackUrl),
    });
  } catch (error) {
    if (error instanceof AuthError) {
      // The only distinction worth drawing. Being told you are locked out
      // reveals nothing an attacker did not already know — they typed the
      // address — while leaving someone who mistyped their password four times
      // staring at "invalid credentials" is how support tickets are made.
      if (signInCode(error) === "too_many_attempts") {
        return {
          error:
            "Too many failed attempts for that email. Wait a few minutes and try again.",
        };
      }

      return { error: "Invalid email or password." };
    }

    // A successful signIn finishes by calling redirect(), which works by
    // THROWING a NEXT_REDIRECT control-flow error. Swallowing it here would
    // make a correct login silently do nothing. This rethrow is load-bearing.
    throw error;
  }

  return {};
}

export async function logout(): Promise<void> {
  await signOut({ redirectTo: "/login" });
}
