# Development Plan

Tracks implementation progress against the 15 phases in
[PROJECT_SPEC.md §55](PROJECT_SPEC.md). A phase is only marked complete when it
meets the Definition of Done in [CLAUDE.md](CLAUDE.md): schema correct,
migration works, validation exists, authorization exists, server logic works, UI
works, errors handled, tests exist, typecheck passes, lint passes, relevant
tests pass, documentation updated.

**Schema strategy:** models are added phase by phase, each with its own small,
reviewable migration — not one large upfront migration.

Last updated: 2026-08-13

---

## Phase 1 — Foundation ✅ Complete

| Item | Status |
| --- | --- |
| Next.js 16.3 App Router + React 19.2 + `src/` | ✅ |
| TypeScript strict (+ `noUncheckedIndexedAccess`, `noFallthroughCasesInSwitch`, `noImplicitOverride`) | ✅ |
| Tailwind CSS 4 | ✅ |
| PostgreSQL 17 via Docker Compose, healthchecked | ✅ |
| Prisma 7.9 + `@prisma/adapter-pg`, client singleton | ✅ |
| Environment validation (Zod, fail-fast, `server-only`) | ✅ |
| Vitest 4 (node + jsdom projects) | ✅ |
| Playwright 1.62 + Chromium | ✅ |
| Git repository + `.gitignore` | ✅ |
| Documentation set | ✅ |
| shadcn/ui initialised | ⬜ deferred to Phase 2 (first real UI) |
| Base dashboard layout | ⬜ deferred to Phase 2 |

**Acceptance (PROJECT_SPEC.md §55) — all verified:**

```
pnpm build          ✅ passes (Cache Components enabled)
pnpm lint           ✅ passes
pnpm typecheck      ✅ passes
pnpm db:validate    ✅ schema valid
pnpm test           ✅ 7 tests, 2 projects
pnpm db:seed        ✅ connects to PostgreSQL 17.10
```

**Decisions made in this phase:**

- **Cache Components / PPR: enabled.** Chosen deliberately up front because
  switching later is a real refactor. Cost: every uncached read needs a
  `<Suspense>` boundary, and `dynamic`/`revalidate` route exports are gone.
- **Auth: Auth.js v5** (`next-auth@beta`), per spec.
- **Test runner: Vitest.**
- **Package manager: pnpm**, with build scripts allowlisted for `prisma`,
  `@prisma/engines` and `esbuild` only.
- Docs renamed to the canonical `CLAUDE.md` / `PROJECT_SPEC.md`; the Next.js
  auto-managed `AGENTS.md` is imported from `CLAUDE.md` rather than overwritten.

**Known issue carried into Phase 2 — resolved:** `@auth/prisma-adapter` was
removed entirely. See Phase 2 below.

---

## Phase 2 — Authentication and authorization ✅ Complete

| Item | Status |
| --- | --- |
| `User`, `Role`, `Permission`, `UserRole`, `RolePermission`, `AuditLog` models | ✅ |
| First migration (`20260812235441_init_auth`) applied | ✅ |
| Password hashing (bcryptjs, cost 12, truncation guard) | ✅ |
| Auth.js v5 credentials provider, JWT sessions | ✅ |
| Data Access Layer (`server-only` + `React.cache`) | ✅ |
| `proxy.ts` optimistic redirects | ✅ |
| shadcn/ui initialised (13 components) | ✅ |
| Login page, dashboard shell, permission-filtered navigation | ✅ |
| Seeded roles, 41 permissions, admin user (idempotent) | ✅ |
| Tests: 39 unit, 6 E2E | ✅ |

**Verified:**

```
pnpm verify      ✅ typecheck, lint, prisma validate, 39 unit tests
pnpm build       ✅ /login and /dashboard build as Partial Prerender
pnpm test:e2e    ✅ 6/6 auth flow tests
```

**Decisions made in this phase:**

- **`@auth/prisma-adapter` removed.** Auth.js asserts at runtime that the
  Credentials provider cannot use database sessions, and adding an adapter
  silently flips the default strategy to `database`, breaking login. Under JWT
  sessions the adapter provides nothing — and its Prisma 7 incompatibility
  (peer range stops at v6; imports `PrismaClient` from `@prisma/client`) made it
  unusable regardless. No `Session`/`Account`/`VerificationToken` tables needed.
- **The JWT carries only the user id.** Roles and permissions are re-read from
  the database on every request, memoised per request by `React.cache`. This
  costs one query and makes suspensions and role changes take effect
  immediately, instead of whenever a token happens to expire — which matters
  when revoking a departing employee's POS access.
- **Authorization lives in the DAL, not in layouts.** Layouts do not re-render
  on navigation and cannot stop nested segments from rendering.
- **Login failures are deliberately indistinguishable.** Unknown email, wrong
  password and suspended account all return the same message, and a dummy
  bcrypt compare runs on the no-such-user path so response timing does not
  reveal which emails are registered.

**Follow-ups deferred:**

- [ ] Users and roles management UI (`users.manage` / `roles.manage`) — the
      permission keys and seed exist; the screens do not.
- [ ] Write `AuditLog` entries for sign-in, role changes and user changes. The
      table and indexes exist but nothing writes to it yet.
- [ ] Rate limiting on the login endpoint.
- [ ] Password change / reset flow.

## Phase 3 — Business configuration ⬜ Not started

`BusinessProfile`, `TaxConfiguration`, `TaxRate`, `TaxPeriod`, `Setting`,
document numbering. **Blocked on business inputs** — see
[BIR_REQUIREMENTS.md](BIR_REQUIREMENTS.md).

## Phase 4 — Customers ⬜ Not started

## Phase 5 — Catalog and pricing ⬜ Not started

Includes the reusable server-side pricing engine (FIXED, QUANTITY, AREA_SQFT,
AREA_SQM, LENGTH, PAGES, HOURS, CUSTOM).

## Phase 6 — Materials and inventory ⬜ Not started

Ledger-based; every mutation inside a transaction.

## Phase 7 — Suppliers and purchasing ⬜ Not started

## Phase 8 — Orders and production ⬜ Not started

## Phase 9 — POS ⬜ Not started

## Phase 10 — Finance ⬜ Not started

## Phase 11 — Reports ⬜ Not started

## Phase 12 — BIR-ready reporting ⬜ Not started

Blocked until requirements are verified against authoritative BIR sources.

## Phase 13 — Security and audit hardening ⬜ Not started

## Phase 14 — Marketplace integrations ⬜ Not started

Shopee, TikTok Shop. Adapter architecture, idempotent external orders.

## Phase 15 — Production deployment ⬜ Not started

Hosting, managed PostgreSQL, private object storage, backups **with tested
restores**, monitoring.
