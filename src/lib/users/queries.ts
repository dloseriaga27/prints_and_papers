import "server-only";

import { Prisma } from "@/generated/prisma/client";
import { prisma } from "@/lib/db/prisma";

/** User administration reads. Password hashes are never selected. */

export type UserListParams = { search: string; status: string | null };

export function parseUserParams(
  raw: Record<string, string | string[] | undefined>,
): UserListParams {
  const value = (key: string): string | undefined => {
    const found = raw[key];

    return Array.isArray(found) ? found[0] : found;
  };

  const status = value("status");

  return {
    search: (value("q") ?? "").trim().slice(0, 100),
    status:
      status === "ACTIVE" || status === "INACTIVE" || status === "SUSPENDED"
        ? status
        : null,
  };
}

export async function listUsers(params: UserListParams) {
  const where: Prisma.UserWhereInput = {};

  if (params.status !== null) {
    where.status = params.status as Prisma.UserWhereInput["status"];
  }

  if (params.search !== "") {
    const contains = { contains: params.search, mode: "insensitive" } as const;

    where.OR = [{ name: contains }, { email: contains }];
  }

  return prisma.user.findMany({
    where,
    orderBy: [{ name: "asc" }],
    select: {
      id: true,
      name: true,
      email: true,
      status: true,
      lastLoginAt: true,
      createdAt: true,
      roles: { select: { role: { select: { id: true, name: true } } } },
    },
  });
}

export async function getUser(id: string) {
  return prisma.user.findUnique({
    where: { id },
    select: {
      id: true,
      name: true,
      email: true,
      status: true,
      lastLoginAt: true,
      createdAt: true,
      roles: { select: { roleId: true } },
    },
  });
}

/** Roles a user can be given, with what each one carries. */
export async function listRoles() {
  return prisma.role.findMany({
    orderBy: [{ name: "asc" }],
    select: {
      id: true,
      name: true,
      description: true,
      isSystem: true,
      _count: { select: { permissions: true, users: true } },
    },
  });
}
