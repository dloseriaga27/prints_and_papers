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
