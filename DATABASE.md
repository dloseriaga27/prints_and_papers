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

### Tables

| Table | Model | Purpose |
| --- | --- | --- |
| `users` | `User` | Application users. `password_hash` is bcrypt (cost 12). |
| `roles` | `Role` | Named permission sets. `is_system` marks seeded roles. |
| `permissions` | `Permission` | Capability keyed `resource.action`. |
| `user_roles` | `UserRole` | User ↔ role, composite PK, cascade delete. |
| `role_permissions` | `RolePermission` | Role ↔ permission, composite PK, cascade delete. |
| `audit_logs` | `AuditLog` | Append-only event record. Nothing writes to it yet. |

Notes:

- `audit_logs.user_id` is nullable with `onDelete: SetNull`, so deleting a user
  never destroys the audit trail.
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
pnpm db:seed        # connectivity check (currently no data to seed)
pnpm db:studio      # browse data
```
