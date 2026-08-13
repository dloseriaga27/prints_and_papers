/**
 * Development seed.
 *
 * Run with `pnpm db:seed` (wired via `migrations.seed` in prisma.config.ts).
 * Idempotent — safe to run repeatedly.
 *
 * This runs under `tsx`, outside the Next.js runtime, so:
 *   - `.env` must be loaded explicitly (Prisma 7 does not auto-load it)
 *   - the `@/*` path alias is unavailable; use relative imports
 *   - only modules free of the `server-only` marker may be imported
 */
import "dotenv/config";

import { PrismaPg } from "@prisma/adapter-pg";

import { PrismaClient } from "../src/generated/prisma/client";
import { hashPassword } from "../src/lib/auth/password";
import {
  DEFAULT_ROLE_PERMISSIONS,
  PERMISSION_DESCRIPTIONS,
  PERMISSIONS,
  ROLE_DESCRIPTIONS,
  ROLES,
} from "../src/lib/permissions/permissions";

const connectionString = process.env["DATABASE_URL"];

if (!connectionString) {
  throw new Error("DATABASE_URL is not set. Copy .env.example to .env.");
}

// Seeding creates a known-password administrator. That must never touch a
// production database.
if (process.env["NODE_ENV"] === "production") {
  throw new Error("Refusing to run the development seed with NODE_ENV=production.");
}

const ADMIN_EMAIL = process.env["SEED_ADMIN_EMAIL"] ?? "admin@printsandpapers.local";
const ADMIN_PASSWORD = process.env["SEED_ADMIN_PASSWORD"] ?? "ChangeMe!2026";
const ADMIN_NAME = process.env["SEED_ADMIN_NAME"] ?? "System Administrator";

const adapter = new PrismaPg({ connectionString });
const prisma = new PrismaClient({ adapter });

async function seedPermissions(): Promise<Map<string, string>> {
  await prisma.$transaction(
    PERMISSIONS.map((key) =>
      prisma.permission.upsert({
        where: { key },
        update: { description: PERMISSION_DESCRIPTIONS[key] },
        create: { key, description: PERMISSION_DESCRIPTIONS[key] },
      }),
    ),
  );

  const rows = await prisma.permission.findMany({
    select: { id: true, key: true },
  });

  console.log(`  permissions: ${rows.length}`);

  return new Map(rows.map((row) => [row.key, row.id]));
}

async function seedRoles(permissionIds: Map<string, string>): Promise<void> {
  for (const name of ROLES) {
    const role = await prisma.role.upsert({
      where: { name },
      update: { description: ROLE_DESCRIPTIONS[name], isSystem: true },
      create: { name, description: ROLE_DESCRIPTIONS[name], isSystem: true },
      select: { id: true },
    });

    const desired = DEFAULT_ROLE_PERMISSIONS[name];
    const desiredIds = desired.map((key) => {
      const id = permissionIds.get(key);
      if (!id) {
        throw new Error(`Permission "${key}" was not seeded.`);
      }
      return id;
    });

    // Reconcile rather than wipe-and-recreate, so re-running the seed does not
    // churn rows that an administrator may have already customised elsewhere.
    await prisma.$transaction([
      prisma.rolePermission.deleteMany({
        where: { roleId: role.id, permissionId: { notIn: desiredIds } },
      }),
      prisma.rolePermission.createMany({
        data: desiredIds.map((permissionId) => ({
          roleId: role.id,
          permissionId,
        })),
        skipDuplicates: true,
      }),
    ]);

    console.log(`  role ${name}: ${desiredIds.length} permissions`);
  }
}

async function seedAdminUser(): Promise<void> {
  const adminRole = await prisma.role.findUniqueOrThrow({
    where: { name: "ADMIN" },
    select: { id: true },
  });

  const passwordHash = await hashPassword(ADMIN_PASSWORD);

  const user = await prisma.user.upsert({
    where: { email: ADMIN_EMAIL },
    update: { name: ADMIN_NAME, status: "ACTIVE" },
    // Only set the password on creation — re-seeding must not silently reset a
    // password that has since been changed.
    create: {
      email: ADMIN_EMAIL,
      name: ADMIN_NAME,
      passwordHash,
      status: "ACTIVE",
    },
    select: { id: true, createdAt: true, updatedAt: true },
  });

  await prisma.userRole.upsert({
    where: { userId_roleId: { userId: user.id, roleId: adminRole.id } },
    update: {},
    create: { userId: user.id, roleId: adminRole.id },
  });

  const isNew = user.createdAt.getTime() === user.updatedAt.getTime();
  console.log(`  admin user: ${ADMIN_EMAIL} (${isNew ? "created" : "existing"})`);

  if (isNew) {
    console.log(`  admin password: ${ADMIN_PASSWORD}  <-- change this`);
  }
}

async function main(): Promise<void> {
  console.log("Seeding...");

  const permissionIds = await seedPermissions();
  await seedRoles(permissionIds);
  await seedAdminUser();

  console.log("Seed complete.");
}

main()
  .catch((error: unknown) => {
    console.error("Seed failed:", error);
    process.exitCode = 1;
  })
  .finally(() => {
    void prisma.$disconnect();
  });
