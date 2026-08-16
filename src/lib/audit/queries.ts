import "server-only";

import { Prisma } from "@/generated/prisma/client";
import { prisma } from "@/lib/db/prisma";

import { AUDIT_ACTIONS } from "./audit";

/**
 * Audit reads.
 *
 * The table is append-only and there is no write path here on purpose: an audit
 * log that can be edited from the screen that displays it is not an audit log.
 */

const MS_PER_DAY = 24 * 60 * 60 * 1000;

/** The instant a Manila calendar day begins. */
function manilaMidnight(day: string): Date {
  return new Date(`${day}T00:00:00.000+08:00`);
}

export type AuditListParams = {
  search: string;
  action: string | null;
  entityType: string | null;
  userId: string | null;
  from: string | null;
  to: string | null;
  page: number;
};

export const AUDIT_PAGE_SIZE = 50;

export function parseAuditParams(
  raw: Record<string, string | string[] | undefined>,
): AuditListParams {
  const value = (key: string): string | undefined => {
    const found = raw[key];

    return Array.isArray(found) ? found[0] : found;
  };

  const action = value("action");
  const isDate = (candidate: string | undefined): candidate is string =>
    candidate !== undefined && /^\d{4}-\d{2}-\d{2}$/.test(candidate);

  const page = Number.parseInt(value("page") ?? "1", 10);

  return {
    search: (value("q") ?? "").trim().slice(0, 100),
    action:
      action !== undefined && (AUDIT_ACTIONS as readonly string[]).includes(action)
        ? action
        : null,
    entityType: (value("entity") ?? "").trim() || null,
    userId: (value("user") ?? "").trim() || null,
    from: isDate(value("from")) ? (value("from") ?? null) : null,
    to: isDate(value("to")) ? (value("to") ?? null) : null,
    page: Number.isInteger(page) && page > 0 ? page : 1,
  };
}

export async function listAuditEvents(params: AuditListParams) {
  const where: Prisma.AuditLogWhereInput = {};

  if (params.action !== null) {
    where.action = params.action;
  }

  if (params.entityType !== null) {
    where.entityType = params.entityType;
  }

  if (params.userId !== null) {
    where.userId = params.userId;
  }

  if (params.from !== null || params.to !== null) {
    where.createdAt = {
      ...(params.from === null
        ? {}
        : { gte: manilaMidnight(params.from) }),
      // Inclusive of the whole `to` day: everything before the *next* Manila
      // midnight. Adding a day in milliseconds rather than to the day number,
      // which would turn the 31st into a 32nd.
      ...(params.to === null
        ? {}
        : { lt: new Date(manilaMidnight(params.to).getTime() + MS_PER_DAY) }),
    };
  }

  if (params.search !== "") {
    const contains = { contains: params.search, mode: "insensitive" } as const;

    where.OR = [
      { entityId: contains },
      { entityType: contains },
      { ipAddress: contains },
      { user: { name: contains } },
      { user: { email: contains } },
    ];
  }

  const [events, total] = await prisma.$transaction([
    prisma.auditLog.findMany({
      where,
      orderBy: { createdAt: "desc" },
      skip: (params.page - 1) * AUDIT_PAGE_SIZE,
      take: AUDIT_PAGE_SIZE,
      select: {
        id: true,
        action: true,
        entityType: true,
        entityId: true,
        oldValues: true,
        newValues: true,
        ipAddress: true,
        createdAt: true,
        user: { select: { id: true, name: true, email: true } },
      },
    }),
    prisma.auditLog.count({ where }),
  ]);

  return { events, total, pageSize: AUDIT_PAGE_SIZE };
}

/** Entity types that actually appear in the log, for the filter. */
export async function listAuditEntityTypes(): Promise<string[]> {
  const rows = await prisma.auditLog.groupBy({
    by: ["entityType"],
    orderBy: { entityType: "asc" },
  });

  return rows.map((row) => row.entityType);
}

/** Users who have done something, for the filter. */
export async function listAuditActors() {
  return prisma.user.findMany({
    where: { auditLogs: { some: {} } },
    orderBy: { name: "asc" },
    select: { id: true, name: true },
  });
}
