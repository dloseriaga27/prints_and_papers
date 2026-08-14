import "server-only";

import type { Prisma } from "@/generated/prisma/client";

import type { prisma } from "./prisma";

/**
 * Anything that can run a query: the singleton client, or the transactional
 * client handed to a `$transaction` callback.
 *
 * Every write helper takes this rather than importing `prisma` directly, so it
 * can be composed into a larger transaction. That matters for POS, where the
 * order, invoice, payment, inventory movements and audit events must commit or
 * roll back together (CLAUDE.md — "POS").
 */
export type Db = typeof prisma | Prisma.TransactionClient;
