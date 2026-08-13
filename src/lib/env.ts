import "server-only";

import { z } from "zod";

/**
 * Server-side environment validation.
 *
 * Per the Next.js data-security guidance, only server modules read
 * `process.env` — this file is the single place that does it, and it fails
 * fast at import time rather than surfacing an undefined connection string
 * somewhere deep inside a transaction.
 *
 * NOTE: `NEXT_PUBLIC_*` values are inlined at build time and are NOT secret;
 * they are deliberately not validated here.
 */
const serverEnvSchema = z.object({
  NODE_ENV: z
    .enum(["development", "test", "production"])
    .default("development"),

  DATABASE_URL: z
    .string()
    .min(1, "DATABASE_URL is required")
    .refine(
      (value) =>
        value.startsWith("postgresql://") || value.startsWith("postgres://"),
      "DATABASE_URL must be a PostgreSQL connection string",
    ),

  // Auth.js signing secret. Generate with `pnpm dlx auth secret`.
  AUTH_SECRET: z
    .string()
    .min(32, "AUTH_SECRET must be at least 32 characters"),
});

export type ServerEnv = z.infer<typeof serverEnvSchema>;

function loadServerEnv(): ServerEnv {
  const parsed = serverEnvSchema.safeParse(process.env);

  if (!parsed.success) {
    // Report every problem at once, and never echo the values themselves.
    const issues = parsed.error.issues
      .map((issue) => `  - ${issue.path.join(".") || "(root)"}: ${issue.message}`)
      .join("\n");

    throw new Error(
      `Invalid server environment configuration:\n${issues}\n\n` +
        `Copy .env.example to .env and fill in the missing values.`,
    );
  }

  return parsed.data;
}

export const env = loadServerEnv();
