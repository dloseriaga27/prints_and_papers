// Prisma 7 moved configuration out of package.json and out of schema.prisma.
// The datasource URL is required here for every `prisma migrate` / `prisma db`
// command, and Prisma's CLI no longer auto-loads `.env` — hence `dotenv/config`.
import "dotenv/config";
import { defineConfig, env } from "prisma/config";

export default defineConfig({
  schema: "prisma/schema.prisma",
  migrations: {
    path: "prisma/migrations",
    // `prisma db seed` runs this; `migrate dev` no longer seeds implicitly.
    seed: "tsx prisma/seed.ts",
  },
  datasource: {
    // `env()` throws if DATABASE_URL is missing — fail fast rather than
    // silently connecting somewhere unintended.
    url: env("DATABASE_URL"),
  },
});
