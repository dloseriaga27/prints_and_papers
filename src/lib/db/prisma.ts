import "server-only";

import { PrismaPg } from "@prisma/adapter-pg";

import { PrismaClient } from "@/generated/prisma/client";
import { env } from "@/lib/env";

/**
 * Prisma 7 client singleton.
 *
 * Two things differ from Prisma 5/6:
 *   1. `PrismaClient` comes from the generated output, not `@prisma/client`.
 *   2. A driver adapter is mandatory — there is no bundled query engine.
 *
 * The `globalThis` cache keeps dev-mode hot reload from opening a new pool on
 * every edit.
 */
const globalForPrisma = globalThis as unknown as {
  prisma: PrismaClient | undefined;
};

function createPrismaClient(): PrismaClient {
  const adapter = new PrismaPg({
    connectionString: env.DATABASE_URL,
    // Prisma 7 delegates pooling to `pg`, whose defaults are NOT Prisma's old
    // ones — in particular `connectionTimeoutMillis` defaults to 0 (wait
    // forever). A POS terminal must fail loudly rather than hang mid-sale.
    max: 10,
    connectionTimeoutMillis: 5_000,
    idleTimeoutMillis: 30_000,
  });

  return new PrismaClient({
    adapter,
    log: env.NODE_ENV === "development" ? ["warn", "error"] : ["error"],
  });
}

export const prisma: PrismaClient =
  globalForPrisma.prisma ?? createPrismaClient();

if (env.NODE_ENV !== "production") {
  globalForPrisma.prisma = prisma;
}
