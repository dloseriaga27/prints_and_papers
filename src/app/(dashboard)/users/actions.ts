"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";

import { getCurrentUser } from "@/lib/auth/dal";
import {
  createUser,
  resetPassword,
  updateUser,
  UserError,
  UserNotFoundError,
} from "@/lib/users/service";
import {
  createUserSchema,
  resetPasswordSchema,
  userSchema,
} from "@/validations/user";

export type UserFormState = {
  error?: string;
  fieldErrors?: Record<string, string[] | undefined>;
  success?: string;
};

function toFormState(error: unknown): UserFormState | null {
  if (error instanceof UserError) {
    return {
      error: error.message,
      ...(error.field === undefined
        ? {}
        : { fieldErrors: { [error.field]: [error.message] } }),
    };
  }

  if (error instanceof UserNotFoundError) {
    return { error: "That account no longer exists." };
  }

  return null;
}

/** Reads the form, including the repeated `roleIds` checkboxes. */
function read(formData: FormData): Record<string, unknown> {
  const raw: Record<string, unknown> = {
    name: formData.get("name") ?? "",
    email: formData.get("email") ?? "",
    status: formData.get("status") ?? "ACTIVE",
    roleIds: formData.getAll("roleIds").filter(
      (value): value is string => typeof value === "string" && value !== "",
    ),
  };

  const password = formData.get("password");

  if (typeof password === "string" && password !== "") {
    raw["password"] = password;
  }

  return raw;
}

export async function createUserAction(
  _previousState: UserFormState,
  formData: FormData,
): Promise<UserFormState> {
  const actor = await getCurrentUser();

  if (!actor) {
    return { error: "Your session has expired. Sign in again." };
  }

  if (!actor.permissions.has("users.manage")) {
    return { error: "You do not have permission to manage accounts." };
  }

  const parsed = createUserSchema.safeParse(read(formData));

  if (!parsed.success) {
    return {
      error: "Check the highlighted fields.",
      fieldErrors: z.flattenError(parsed.error).fieldErrors,
    };
  }

  try {
    await createUser(parsed.data, actor.id);
  } catch (error) {
    const state = toFormState(error);

    if (state !== null) {
      return state;
    }

    throw error;
  }

  revalidatePath("/users");
  redirect("/users");
}

export async function updateUserAction(
  userId: string,
  _previousState: UserFormState,
  formData: FormData,
): Promise<UserFormState> {
  const actor = await getCurrentUser();

  if (!actor) {
    return { error: "Your session has expired. Sign in again." };
  }

  if (!actor.permissions.has("users.manage")) {
    return { error: "You do not have permission to manage accounts." };
  }

  const parsed = userSchema.safeParse(read(formData));

  if (!parsed.success) {
    return {
      error: "Check the highlighted fields.",
      fieldErrors: z.flattenError(parsed.error).fieldErrors,
    };
  }

  // Locking *yourself* out is the easiest mistake to make on this screen, and
  // the service's last-administrator check would not catch it while another
  // administrator exists.
  if (
    userId === actor.id &&
    parsed.data.status !== "ACTIVE"
  ) {
    return {
      error:
        "You cannot deactivate your own account. Ask another administrator to do it.",
      fieldErrors: { status: ["This is your own account."] },
    };
  }

  try {
    await updateUser(userId, parsed.data, actor.id);
  } catch (error) {
    const state = toFormState(error);

    if (state !== null) {
      return state;
    }

    throw error;
  }

  revalidatePath("/users");
  revalidatePath(`/users/${userId}`);
  redirect("/users");
}

export async function resetPasswordAction(
  userId: string,
  _previousState: UserFormState,
  formData: FormData,
): Promise<UserFormState> {
  const actor = await getCurrentUser();

  if (!actor) {
    return { error: "Your session has expired. Sign in again." };
  }

  if (!actor.permissions.has("users.manage")) {
    return { error: "You do not have permission to manage accounts." };
  }

  const parsed = resetPasswordSchema.safeParse({
    password: formData.get("password") ?? "",
  });

  if (!parsed.success) {
    return {
      error: "Check the password.",
      fieldErrors: z.flattenError(parsed.error).fieldErrors,
    };
  }

  try {
    await resetPassword(userId, parsed.data.password, actor.id);
  } catch (error) {
    const state = toFormState(error);

    if (state !== null) {
      return state;
    }

    throw error;
  }

  revalidatePath(`/users/${userId}`);

  return { success: "Password changed." };
}
