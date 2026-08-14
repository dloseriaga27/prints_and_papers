# Database

Documents the schema **as actually implemented**, not as planned. The full
target entity list lives in [PROJECT_SPEC.md §40](PROJECT_SPEC.md); this file
only describes what exists in `prisma/schema.prisma` today.

Last updated: 2026-08-13 (Phase 2)

## Current state

### Migrations

| Migration | Contents |
| --- | --- |
| `20260812235441_init_auth` | Users, roles, permissions, join tables, audit log |
| `20260813141156_business_configuration` | Business profile, tax configuration, rates, periods, document sequences, settings — plus hand-written CHECK constraints |

### Tables

| Table | Model | Purpose |
| --- | --- | --- |
| `users` | `User` | Application users. `password_hash` is bcrypt (cost 12). |
| `roles` | `Role` | Named permission sets. `is_system` marks seeded roles. |
| `permissions` | `Permission` | Capability keyed `resource.action`. |
| `user_roles` | `UserRole` | User ↔ role, composite PK, cascade delete. |
| `role_permissions` | `RolePermission` | Role ↔ permission, composite PK, cascade delete. |
| `audit_logs` | `AuditLog` | Append-only event record. Written by `writeAuditLog`. |
| `business_profile` | `BusinessProfile` | Registration details for invoices and reports. Exactly one row. |
| `tax_configurations` | `TaxConfiguration` | Effective-dated registration/regime. Superseded, never edited. |
| `tax_rates` | `TaxRate` | Effective-dated rates, with `basis` separating gross-sales tax from invoice-line tax. |
| `tax_periods` | `TaxPeriod` | Monthly/quarterly/annual periods with `OPEN`/`UNDER_REVIEW`/`LOCKED`. |
| `document_sequences` | `DocumentSequence` | Server-side numbering, with optional BIR Authority to Print serial range. |
| `settings` | `Setting` | Key/value JSONB for non-financial configuration. |

Notes:

- `audit_logs.user_id` is nullable with `onDelete: SetNull`, so deleting a user
  never destroys the audit trail.
- **Effective-dated ranges are half-open**: `effective_from` is included,
  `effective_to` is the first day *not* covered, `NULL` means current. A
  changeover shares no day and leaves no gap. Non-overlap is enforced by the
  service layer (`supersedePatch`), not by a database constraint — Prisma cannot
  model an exclusion constraint, and adding one would fight future migrations.
- **`business_profile` holds exactly one row**: `singleton` is `UNIQUE` *and*
  constrained to `true` by a CHECK, so a second profile is impossible and no
  report has to choose between two.
- **12 CHECK constraints are hand-written** at the end of the migration (rate
  between 0 and 100, ordered effective ranges, ordered ATP ranges, a locked
  period must record `locked_at`, and so on). Prisma does not manage CHECK
  constraints and leaves them alone; `prisma migrate status` reports no drift.
- **`document_sequences.next_number` is advanced with an atomic
  `UPDATE ... RETURNING`** (Prisma's `increment`) inside the caller's
  transaction. No read-modify-write window, so no duplicate invoice numbers, and
  a rolled-back transaction returns the number rather than leaving a gap.
- There are deliberately **no `Session` / `Account` / `VerificationToken`
  tables**. Auth.js uses JWT sessions (mandatory with the Credentials
  provider), so no server-side session storage is required.
- Permissions are rows rather than an enum because roles are managed at runtime
  through the `roles.manage` permission.

### Seeded data

`pnpm db:seed` is idempotent and creates 41 permissions, 7 system roles
(ADMIN, MANAGER, CASHIER, DESIGNER, PRODUCTION, INVENTORY, ACCOUNTANT) with 128
role-permission grants, and one administrator. Re-running never resets an
existing user's password.

It also seeds the business configuration from
[src/config/business-defaults.ts](src/config/business-defaults.ts): a non-VAT
percentage-tax configuration, both historical percentage tax rates (1% for the
CREATE period, 3% from 1 July 2023), the 2026 quarterly and annual periods with
their statutory 2551Q deadlines, and six document sequences.

Two things it deliberately does **not** do:

- **No business profile.** The registered address is required on every invoice
  and is not known yet; a placeholder could end up printed on a real document.
  It is entered through Settings instead.
- **Never rewinds `next_number`.** Re-seeding updates a sequence's prefix and
  padding only — rewinding would re-issue an invoice number already used.

## Engine and connection

| Aspect | Value |
| --- | --- |
| Database | PostgreSQL 17.10 (`postgres:17-alpine`) |
| Local host | `localhost:5432` via `docker-compose.yml` |
| Database name | `prints_and_papers` |
| Application role | `pnp_app` |
| Collation | initialised with `--locale=C` for deterministic `ORDER BY` |
| ORM | Prisma 7.9.1 |
| Driver | `@prisma/adapter-pg` (a driver adapter is mandatory in Prisma 7) |
| Client output | `src/generated/prisma` (gitignored; regenerated on install) |

## Prisma 7 conventions used here

These differ from Prisma 5/6 and are easy to regress:

- Generator is `provider = "prisma-client"` with a **required** `output`.
  `prisma-client-js` is legacy.
- The `datasource` block deliberately has **no `url`**. The connection string is
  supplied by [`prisma.config.ts`](prisma.config.ts), which is also where the
  seed command is configured.
- The Prisma CLI **does not auto-load `.env`** — `prisma.config.ts` imports
  `dotenv/config`.
- `PrismaClient` is imported from `@/generated/prisma/client`, **not**
  `@prisma/client`. `@prisma/client` remains a runtime dependency.
- There is no bundled query engine; queries compile via WASM and execute through
  `pg`. `next.config.ts` lists `@prisma/client`, `@prisma/adapter-pg` and `pg`
  in `serverExternalPackages` so Turbopack does not try to bundle them.
- `prisma migrate dev` no longer implicitly generates or seeds.
- `$use()` middleware is removed — use client extensions (`$extends`) for
  cross-cutting concerns such as audit logging.

## Connection pooling

Prisma 7 delegates pooling to `pg`, whose defaults are **not** Prisma 6's. In
particular `connectionTimeoutMillis` defaults to `0` (wait forever), which would
hang a POS terminal mid-sale. [`src/lib/db/prisma.ts`](src/lib/db/prisma.ts)
sets these explicitly:

| Option | Value | Reason |
| --- | --- | --- |
| `max` | 10 | Bounded pool for a single app instance |
| `connectionTimeoutMillis` | 5000 | Fail loudly rather than hang |
| `idleTimeoutMillis` | 30000 | Release idle connections |

## Conventions for future models

Committed to now so the schema stays coherent as it grows:

- **Money**: `Decimal @db.Decimal(12, 2)`. Rates/multipliers use a wider scale
  (e.g. `@db.Decimal(5, 4)`). Never `Float`. Construct `Prisma.Decimal` from
  **strings**, never float literals.
- **Timestamps**: `DateTime` with `@default(now())` / `@updatedAt`.
- **Stable statuses**: Prisma `enum`.
- **Flexible metadata**: `Json? @db.JsonB`, only where genuinely unstructured.
- **Table naming**: `@@map` to `snake_case` plural; fields `@map` to
  `snake_case`.
- **Indexes**: every foreign key, every document number (unique), and composite
  indexes driven by real query patterns (e.g. `@@index([status, createdAt])`).
- **Financial history is append-only**: inventory movements, payments, refunds
  and invoices are never edited in place — corrections are new reversal rows.

## Verifying

```bash
pnpm db:validate    # schema is valid
pnpm db:generate    # regenerate the client
pnpm db:seed        # idempotent: auth data + business configuration
pnpm db:studio      # browse data
```
