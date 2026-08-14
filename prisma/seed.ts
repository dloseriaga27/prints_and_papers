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

import {
  ACCOUNTING_PERIOD,
  CONFIGURATION_EFFECTIVE_FROM,
  DOCUMENT_SEQUENCES,
  FISCAL_YEAR_START_MONTH,
  INVOICE_THRESHOLD,
  NON_VAT_INVOICE_NOTICE,
  PERCENTAGE_TAX_RATES,
  REGISTRATION_TYPE,
  SEED_PERIOD_YEAR,
} from "../src/config/business-defaults";
import { PrismaClient } from "../src/generated/prisma/client";
import { hashPassword } from "../src/lib/auth/password";
import {
  DEFAULT_ROLE_PERMISSIONS,
  PERMISSION_DESCRIPTIONS,
  PERMISSIONS,
  ROLE_DESCRIPTIONS,
  ROLES,
} from "../src/lib/permissions/permissions";
import {
  percentageTaxDeadline,
  periodBounds,
  periodLabel,
} from "../src/lib/tax/periods";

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

/** UTC midnight from a `YYYY-MM-DD` string, matching `@db.Date`. */
function isoDate(value: string): Date {
  return new Date(`${value}T00:00:00.000Z`);
}

/**
 * Business and tax configuration (Phase 3).
 *
 * The business *profile* is deliberately NOT seeded: the registered address is
 * not known yet, it is required on every invoice, and a placeholder address
 * could be printed on a real document. It is entered through Settings instead.
 */
async function seedTaxConfiguration(): Promise<void> {
  const effectiveFrom = isoDate(CONFIGURATION_EFFECTIVE_FROM);

  const configuration = await prisma.taxConfiguration.upsert({
    where: { effectiveFrom },
    update: {
      registrationType: REGISTRATION_TYPE,
      accountingPeriod: ACCOUNTING_PERIOD,
      fiscalYearStartMonth: FISCAL_YEAR_START_MONTH,
      invoiceNotice: NON_VAT_INVOICE_NOTICE,
      invoiceThreshold: INVOICE_THRESHOLD,
    },
    create: {
      registrationType: REGISTRATION_TYPE,
      accountingPeriod: ACCOUNTING_PERIOD,
      fiscalYearStartMonth: FISCAL_YEAR_START_MONTH,
      invoiceNotice: NON_VAT_INVOICE_NOTICE,
      invoiceThreshold: INVOICE_THRESHOLD,
      effectiveFrom,
      notes:
        "Seeded from confirmed business answers. Taxpayer type, income tax regime, RDO code and invoice authorisation are still to be confirmed.",
    },
    select: { registrationType: true },
  });

  console.log(`  tax configuration: ${configuration.registrationType}`);

  for (const rate of PERCENTAGE_TAX_RATES) {
    await prisma.taxRate.upsert({
      where: {
        kind_effectiveFrom: {
          kind: "PERCENTAGE_TAX",
          effectiveFrom: isoDate(rate.from),
        },
      },
      update: {
        rate: rate.rate,
        basis: "GROSS_SALES",
        effectiveTo: rate.to === null ? null : isoDate(rate.to),
        legalBasis: rate.legalBasis,
      },
      create: {
        kind: "PERCENTAGE_TAX",
        basis: "GROSS_SALES",
        rate: rate.rate,
        effectiveFrom: isoDate(rate.from),
        effectiveTo: rate.to === null ? null : isoDate(rate.to),
        legalBasis: rate.legalBasis,
      },
    });

    console.log(
      `  percentage tax rate: ${rate.rate}% from ${rate.from} to ${rate.to ?? "present"}`,
    );
  }
}

/**
 * Quarterly and annual periods for the seeded year.
 *
 * Quarterly deadlines are the statutory 25th of the following month (BIR Form
 * 2551Q). The annual deadline is left unset rather than guessed — it depends on
 * which return is filed, which is not confirmed yet.
 */
async function seedTaxPeriods(): Promise<void> {
  const quarters = [1, 2, 3, 4] as const;

  for (const sequence of quarters) {
    const bounds = periodBounds(
      "QUARTERLY",
      SEED_PERIOD_YEAR,
      sequence,
      FISCAL_YEAR_START_MONTH,
    );

    await prisma.taxPeriod.upsert({
      where: {
        kind_year_sequence: {
          kind: "QUARTERLY",
          year: SEED_PERIOD_YEAR,
          sequence,
        },
      },
      update: {
        startDate: bounds.startDate,
        endDate: bounds.endDate,
        filingDeadline: percentageTaxDeadline(bounds.endDate),
      },
      create: {
        kind: "QUARTERLY",
        year: SEED_PERIOD_YEAR,
        sequence,
        startDate: bounds.startDate,
        endDate: bounds.endDate,
        filingDeadline: percentageTaxDeadline(bounds.endDate),
      },
    });
  }

  const annual = periodBounds(
    "ANNUAL",
    SEED_PERIOD_YEAR,
    1,
    FISCAL_YEAR_START_MONTH,
  );

  await prisma.taxPeriod.upsert({
    where: {
      kind_year_sequence: { kind: "ANNUAL", year: SEED_PERIOD_YEAR, sequence: 1 },
    },
    update: { startDate: annual.startDate, endDate: annual.endDate },
    create: {
      kind: "ANNUAL",
      year: SEED_PERIOD_YEAR,
      sequence: 1,
      startDate: annual.startDate,
      endDate: annual.endDate,
    },
  });

  console.log(
    `  tax periods: ${quarters.map((q) => periodLabel("QUARTERLY", SEED_PERIOD_YEAR, q)).join(", ")}, ${periodLabel("ANNUAL", SEED_PERIOD_YEAR, 1)}`,
  );
}

/**
 * Document number series.
 *
 * `nextNumber` is never touched on update. Re-seeding must not rewind a series
 * and hand out an invoice number that has already been issued.
 */
async function seedDocumentSequences(): Promise<void> {
  for (const sequence of DOCUMENT_SEQUENCES) {
    await prisma.documentSequence.upsert({
      where: { documentType: sequence.documentType },
      update: { prefix: sequence.prefix, padding: sequence.padding },
      create: {
        documentType: sequence.documentType,
        prefix: sequence.prefix,
        padding: sequence.padding,
      },
    });
  }

  console.log(`  document sequences: ${DOCUMENT_SEQUENCES.length}`);
}

async function main(): Promise<void> {
  console.log("Seeding...");

  const permissionIds = await seedPermissions();
  await seedRoles(permissionIds);
  await seedAdminUser();
  await seedTaxConfiguration();
  await seedTaxPeriods();
  await seedDocumentSequences();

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
