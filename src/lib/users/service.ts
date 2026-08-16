import "server-only";

import { writeAuditLog } from "@/lib/audit/audit";
import { hashPassword } from "@/lib/auth/password";
import { prisma } from "@/lib/db/prisma";
import type { CreateUserInput, UserInput } from "@/validations/user";

/**
 * User administration.
 *
 * Two rules run through all of it:
 *
 *   1. **Accounts are deactivated, never deleted.** A deleted user takes the
 *      meaning of every audit row that names them; the FKs are `SetNull`, so
 *      the trail survives, but "someone who no longer exists" is a worse answer
 *      than "Maria, now inactive".
 *   2. **The last administrator cannot be locked out.** Removing the last
 *      account that can manage users leaves a system nobody can administer, and
 *      the only fix is a database console.
 */

export class UserNotFoundError extends Error {
  constructor(id: string) {
    super(`No user with id ${id}.`);
    this.name = "UserNotFoundError";
  }
}

export const USER_ERROR_CODES = [
  "EMAIL_TAKEN",
  "LAST_ADMIN",
  "SELF_LOCKOUT",
] as const;

export type UserErrorCode = (typeof USER_ERROR_CODES)[number];

export class UserError extends Error {
  readonly code: UserErrorCode;
  readonly field: string | undefined;

  constructor(code: UserErrorCode, message: string, field?: string) {
    super(message);
    this.name = "UserError";
    this.code = code;
    this.field = field;
  }
}

/** Roles that carry the permission to administer users. */
async function adminRoleIds(): Promise<string[]> {
  const roles = await prisma.role.findMany({
    where: { permissions: { some: { permission: { key: "users.manage" } } } },
    select: { id: true },
  });

  return roles.map((role) => role.id);
}

/**
 * Refuses a change that would leave nobody able to administer the system.
 *
 * Checked against the state *after* the change, counting only active accounts —
 * an inactive administrator cannot sign in to fix anything.
 */
async function assertAdminRemains(
  userId: string,
  nextRoleIds: readonly string[],
  nextStatus: string,
): Promise<void> {
  const adminRoles = await adminRoleIds();

  if (adminRoles.length === 0) {
    return;
  }

  const stillAdmin =
    nextStatus === "ACTIVE" &&
    nextRoleIds.some((roleId) => adminRoles.includes(roleId));

  if (stillAdmin) {
    return;
  }

  const others = await prisma.user.count({
    where: {
      id: { not: userId },
      status: "ACTIVE",
      roles: { some: { roleId: { in: adminRoles } } },
    },
  });

  if (others === 0) {
    throw new UserError(
      "LAST_ADMIN",
      "This is the only active account that can manage users. Give another account that permission first, or the system will have no administrator.",
      "roleIds",
    );
  }
}

export async function createUser(
  input: CreateUserInput,
  actorId: string,
): Promise<{ id: string }> {
  const existing = await prisma.user.findUnique({
    where: { email: input.email },
    select: { id: true },
  });

  if (existing !== null) {
    throw new UserError(
      "EMAIL_TAKEN",
      "An account already uses that email address.",
      "email",
    );
  }

  const passwordHash = await hashPassword(input.password);

  return prisma.$transaction(async (tx) => {
    const created = await tx.user.create({
      data: {
        name: input.name,
        email: input.email,
        status: input.status,
        passwordHash,
        roles: {
          create: input.roleIds.map((roleId) => ({ roleId })),
        },
      },
      select: { id: true, name: true, email: true, status: true },
    });

    // The hash is never in the payload; `redactSensitive` would strip it, but
    // it should not be reaching the writer in the first place.
    await writeAuditLog(tx, {
      action: "USER_CREATED",
      entityType: "User",
      entityId: created.id,
      userId: actorId,
      newValues: { ...created, roles: input.roleIds.length },
    });

    return { id: created.id };
  });
}

export async function updateUser(
  id: string,
  input: UserInput,
  actorId: string,
): Promise<void> {
  const existing = await prisma.user.findUnique({
    where: { id },
    select: {
      id: true,
      name: true,
      email: true,
      status: true,
      roles: { select: { roleId: true } },
    },
  });

  if (existing === null) {
    throw new UserNotFoundError(id);
  }

  if (existing.email !== input.email) {
    const clash = await prisma.user.findUnique({
      where: { email: input.email },
      select: { id: true },
    });

    if (clash !== null) {
      throw new UserError(
        "EMAIL_TAKEN",
        "An account already uses that email address.",
        "email",
      );
    }
  }

  await assertAdminRemains(id, input.roleIds, input.status);

  await prisma.$transaction(async (tx) => {
    // Roles are replaced wholesale: the form states the complete set, and
    // diffing would be more code with more ways to leave a stale grant behind.
    await tx.userRole.deleteMany({ where: { userId: id } });

    const updated = await tx.user.update({
      where: { id },
      data: {
        name: input.name,
        email: input.email,
        status: input.status,
        roles: { create: input.roleIds.map((roleId) => ({ roleId })) },
      },
      select: { id: true, name: true, email: true, status: true },
    });

    await writeAuditLog(tx, {
      action: "USER_UPDATED",
      entityType: "User",
      entityId: id,
      userId: actorId,
      oldValues: {
        name: existing.name,
        email: existing.email,
        status: existing.status,
        roles: existing.roles.length,
      },
      newValues: { ...updated, roles: input.roleIds.length },
    });

    await writeAuditLog(tx, {
      action: "USER_ROLES_CHANGED",
      entityType: "User",
      entityId: id,
      userId: actorId,
      oldValues: { roleIds: existing.roles.map((role) => role.roleId) },
      newValues: { roleIds: input.roleIds },
    });
  });
}

/**
 * Sets a new password.
 *
 * Separate from the profile edit on purpose: changing someone's password is a
 * different decision from correcting their name, and it deserves its own audit
 * row rather than being buried in a general update.
 */
export async function resetPassword(
  id: string,
  password: string,
  actorId: string,
): Promise<void> {
  const user = await prisma.user.findUnique({
    where: { id },
    select: { id: true, email: true },
  });

  if (user === null) {
    throw new UserNotFoundError(id);
  }

  const passwordHash = await hashPassword(password);

  await prisma.$transaction(async (tx) => {
    await tx.user.update({ where: { id }, data: { passwordHash } });

    await writeAuditLog(tx, {
      action: "USER_UPDATED",
      entityType: "User",
      entityId: id,
      userId: actorId,
      // What changed, never what it changed to.
      newValues: { passwordReset: true, email: user.email },
    });
  });
}

export { UserError as UserAdminError };
