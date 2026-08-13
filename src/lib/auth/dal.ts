import "server-only";

import { cache } from "react";
import { redirect } from "next/navigation";

import { auth } from "@/auth";
import { prisma } from "@/lib/db/prisma";
import type { Permission } from "@/lib/permissions/permissions";

/**
 * Data Access Layer — the primary authorization mechanism.
 *
 * The Next.js authentication guide is explicit that checks belong as close to
 * the data as possible, NOT in layouts: layouts do not re-render on navigation,
 * and a layout cannot stop the router from rendering nested segments or from
 * including them in the RSC payload. Every Server Action and Route Handler must
 * therefore call into this module itself — a page-level check does not cover
 * the actions defined within it.
 *
 * Permissions are read from the database on every request rather than carried
 * in the JWT. That costs one query (memoised per request by `React.cache`) and
 * buys immediate effect for suspensions and role changes — a fired employee
 * loses POS access now, not whenever their token happens to expire.
 */

export type CurrentUser = {
  id: string;
  email: string;
  name: string;
  roles: string[];
  permissions: Set<Permission>;
};

/**
 * The signed-in user, or `null`. Memoised for the lifetime of one request, so
 * calling it from several components costs a single query.
 */
export const getCurrentUser = cache(async (): Promise<CurrentUser | null> => {
  const session = await auth();
  const userId = session?.user?.id;

  if (!userId) {
    return null;
  }

  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: {
      id: true,
      email: true,
      name: true,
      status: true,
      roles: {
        select: {
          role: {
            select: {
              name: true,
              permissions: {
                select: { permission: { select: { key: true } } },
              },
            },
          },
        },
      },
    },
  });

  // A valid token for a deleted or deactivated account grants nothing.
  if (!user || user.status !== "ACTIVE") {
    return null;
  }

  const permissions = new Set<Permission>();
  for (const { role } of user.roles) {
    for (const { permission } of role.permissions) {
      permissions.add(permission.key as Permission);
    }
  }

  return {
    id: user.id,
    email: user.email,
    name: user.name,
    roles: user.roles.map(({ role }) => role.name),
    permissions,
  };
});

/** Thrown when an authenticated user lacks the required permission. */
export class ForbiddenError extends Error {
  readonly permission: Permission;

  constructor(permission: Permission) {
    super(`Missing required permission: ${permission}`);
    this.name = "ForbiddenError";
    this.permission = permission;
  }
}

/**
 * Require an authenticated, active user. Redirects to the login page otherwise.
 *
 * Use in Server Components. In Server Actions and Route Handlers prefer
 * `getCurrentUser()` plus an explicit failure, since redirecting is rarely the
 * right response to a programmatic call.
 */
export async function requireUser(): Promise<CurrentUser> {
  const user = await getCurrentUser();

  if (!user) {
    redirect("/login");
  }

  return user;
}

/** Non-throwing permission check. */
export async function hasPermission(permission: Permission): Promise<boolean> {
  const user = await getCurrentUser();
  return user?.permissions.has(permission) ?? false;
}

/**
 * Require a specific permission. Redirects unauthenticated users to login and
 * throws `ForbiddenError` for authenticated users who lack the permission.
 */
export async function requirePermission(
  permission: Permission,
): Promise<CurrentUser> {
  const user = await requireUser();

  if (!user.permissions.has(permission)) {
    throw new ForbiddenError(permission);
  }

  return user;
}
