import { z } from "zod";

/**
 * Boundary validation for user administration.
 *
 * The password rule is a floor, not a policy: length beats composition rules,
 * which mostly teach people to end passwords with `1!`. Everything else about
 * an account — which roles it has, whether it is active — is checked against
 * the database by the service, because it depends on state this cannot see.
 */

export const USER_STATUSES = ["ACTIVE", "INACTIVE", "SUSPENDED"] as const;

/** Long enough to resist offline guessing against a bcrypt cost-12 hash. */
export const MIN_PASSWORD_LENGTH = 12;

export const passwordSchema = z
  .string()
  .min(
    MIN_PASSWORD_LENGTH,
    `Use at least ${MIN_PASSWORD_LENGTH} characters — length matters more than symbols.`,
  )
  .max(200, "That is longer than any password needs to be.");

export const userSchema = z.strictObject({
  name: z.string().trim().min(1, "A name is required").max(150),
  email: z.email("Enter a valid email address").transform((value) =>
    value.trim().toLowerCase(),
  ),
  status: z.enum(USER_STATUSES).default("ACTIVE"),
  /** Role ids. An account with none can sign in and see nothing. */
  roleIds: z.array(z.uuid("Not a role")).max(20),
});

export type UserInput = z.infer<typeof userSchema>;

export const createUserSchema = userSchema.extend({
  password: passwordSchema,
});

export type CreateUserInput = z.infer<typeof createUserSchema>;

export const resetPasswordSchema = z.strictObject({
  password: passwordSchema,
});
