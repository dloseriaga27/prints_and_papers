# Development Plan

Tracks implementation progress against the 15 phases in
[PROJECT_SPEC.md §55](PROJECT_SPEC.md). A phase is only marked complete when it
meets the Definition of Done in [CLAUDE.md](CLAUDE.md): schema correct,
migration works, validation exists, authorization exists, server logic works, UI
works, errors handled, tests exist, typecheck passes, lint passes, relevant
tests pass, documentation updated.

**Schema strategy:** models are added phase by phase, each with its own small,
reviewable migration — not one large upfront migration.

Last updated: 2026-08-14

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

## Phase 3 — Business configuration 🟡 Built and verified; two inputs outstanding

The blocking answers arrived on 2026-08-13: **Non-VAT, 3% percentage tax**,
**Prints and Papers By Kris / P&P by K**, TIN **669-891-847-00000**, **Sales
Invoice**, filing **quarterly and annually**. See
[BIR_REQUIREMENTS.md](BIR_REQUIREMENTS.md) for what was verified against
published rules, what is assumed, and what is still open.

| Item | Status |
| --- | --- |
| `BusinessProfile`, `TaxConfiguration`, `TaxRate`, `TaxPeriod`, `DocumentSequence`, `Setting` | ✅ |
| Migration `20260813141156_business_configuration` (+ 12 hand-written CHECK constraints) | ✅ |
| `src/lib/tax/` — effective-dating, periods, percentage tax, line tax, TIN | ✅ |
| `src/lib/documents/` — concurrency-safe numbering, ATP range enforcement | ✅ |
| `src/lib/audit/` — audit writer with secret redaction | ✅ |
| `src/validations/business.ts` — Zod schemas | ✅ |
| Settings page, business profile form, server action with authorization + audit | ✅ |
| Seed: tax configuration, rate history, 2026 periods, 6 document sequences | ✅ |
| Tests: 213 unit across 16 files | ✅ |
| E2E `e2e/settings.spec.ts` (6 tests) | ✅ |
| Tax configuration **editing** UI (currently read-only) | ⬜ |
| Business profile **not seeded** — the registered address is unknown | ⬜ |

**Verified:**

```
prisma migrate dev    ✅ applied; CHECK constraints reject bad rows
prisma migrate status  ✅ no drift from the hand-written SQL
prisma db seed         ✅ idempotent
next typegen && tsc    ✅
eslint src prisma e2e  ✅
vitest run             ✅ 213 tests, 16 files, 2 projects
next build             ✅ /settings builds as Partial Prerender
playwright test        ✅ 12/12 (6 auth + 6 settings)
```

The audit path was confirmed against the database, not just in unit tests: saving
the profile through the UI writes a `BUSINESS_PROFILE_CHANGED` row, and
`new_values ? 'passwordHash'` is false — redaction is working end to end.

**Decisions made in this phase:**

- **Percentage tax never touches an invoice.** This is the finding that shaped
  the whole phase. The 3% is the *seller's* tax on quarterly gross sales, not a
  charge to the customer, so `resolveLineTax` returns `NON_TAXABLE` for every
  line under this registration and the 3% is applied once per period in
  reporting. A non-VAT seller adding a tax line would be both wrong and an
  exposure. `TaxRateBasis` (`GROSS_SALES` vs `INVOICE_LINE`) makes the
  distinction structural, and the Zod schema refuses to store percentage tax
  with an `INVOICE_LINE` basis.
- **Rates are effective-dated with half-open ranges.** `effectiveTo` is the
  first day *not* covered, so a changeover has no shared day and no gap. The 1%
  CREATE-era rate is seeded alongside the 3%, so a 2022 report reproduces.
- **Dates are UTC midnights; the business day is Manila.** `@db.Date` columns
  round-trip exactly, and `manilaDate` resolves which day a sale belongs to. A
  sale at 00:30 on 1 April Manila time is 16:30Z on 31 March — filing it in Q1
  would be wrong, and there is a test for exactly that boundary.
- **Document numbers are taken with an atomic `UPDATE ... RETURNING`** inside
  the caller's transaction. A rolled-back sale returns its number, so the series
  has no gaps — which matters, because a gap in an invoice series is something
  an examiner asks about. The cost is that concurrent sales serialise on that
  row; correct numbering is worth more than the concurrency.
- **The business profile is deliberately not seeded.** The registered address is
  required on every invoice and is not known, and a placeholder address could be
  printed on a real document. The Settings form pre-fills the *inputs* with the
  confirmed name and TIN, but nothing is stored until saved.
- **Audit payloads are redacted centrally.** `redactSensitive` strips anything
  key-matching password/token/secret/hash before it can reach `AuditLog`, so a
  caller passing a whole user row cannot leak a hash. This also closes the
  Phase 2 follow-up: the audit table now has a writer, used by the settings
  action.
- **CHECK constraints are hand-written into the migration.** Prisma does not
  model them and leaves them alone; they hold even if a script or a psql session
  bypasses the application.

**Follow-ups deferred:**

- [ ] **₱3M threshold monitoring.** Exceeding ₱3,000,000 in annual gross sales
      forces VAT registration. The system should track rolling 12-month sales
      and warn well before the line, since crossing it unnoticed is expensive.
- [ ] Tax configuration and rate editing UI (supersede, not edit). The service
      layer (`supersedePatch`) exists and is tested; the screens do not.
- [ ] Tax period locking UI and the authorised-adjustment procedure.
- [ ] Holiday calendar for filing deadlines — weekends shift, holidays do not.
- [ ] Remaining Phase 2 debt: sign-in audit events, login rate limiting,
      password change/reset, users and roles management UI.

## Phase 4 — Customers ⬜ Not started

## Phase 5 — Catalog and pricing 🟡 Pricing engine done, catalog not started

The pricing engine was built ahead of the catalogue deliberately: it is pure and
takes the tax rate and category as *input*, so it does not depend on the
business-configuration answers that block Phase 3.

| Item | Status |
| --- | --- |
| `src/lib/money.ts` — Decimal parsing, centavo rounding, peso formatting | ✅ |
| `src/lib/pricing/` — all 8 pricing types, unit conversion, discounts, tax | ✅ |
| Cart aggregation with per-tax-category breakout (`calculatePriceTotals`) | ✅ |
| `src/validations/pricing.ts` — Zod boundary schema (strict, unknown keys rejected) | ✅ |
| Tests: 64 new unit tests (103 total across both projects) | ✅ |
| `Product`, `ProductVariant`, `ServiceOption`, price history models | ⬜ |
| Catalogue CRUD, authorization (`products.*`), UI | ⬜ |

**Verified:**

```
next typegen && tsc --noEmit   ✅
eslint src                     ✅
prisma validate                ✅
vitest run                     ✅ 103 tests, 8 files, 2 projects
```

**Decisions made in this phase:**

- **Rounding order is fixed by the receipt, not by convenience.** Billable units
  are never rounded (a tarpaulin measured in centimetres but priced per sq.ft.
  has a repeating area); the *per-item* price is rounded to centavos and then
  multiplied by quantity. The reverse order produces invoice lines where the
  printed unit price times the quantity does not equal the printed line total.
- **Inclusive tax is derived by subtraction.** The tax-exclusive base is rounded
  and the tax is taken as `net - base`, so `base + tax == net` exactly. Rounding
  both independently leaves a one-centavo hole in the invoice.
- **Tax defaults to `NON_TAXABLE`, never to a guessed rate.** The engine has no
  opinion on VAT status; the caller must pass the configured category and rate.
  Passing a non-zero rate on an exempt/zero-rated line is an error rather than
  being silently ignored.
- **An absolute discount above the line total is rejected, not clamped.** It is
  a data-entry error, and clamping would understate what was actually keyed in.
- **`unitPrice` is not part of the client-facing Zod schema's trust boundary.**
  The schema validates customer-supplied *measurements*; the price itself must
  be loaded from the catalogue server-side.
- **Tax step strings say "Tax", not "VAT".** The regime is unconfirmed
  (BIR_REQUIREMENTS.md Q4) and these strings are persisted in audit trails.

**Follow-ups deferred:**

- [ ] Order-level discounts (senior citizen / PWD). These are not just a
      percentage — under PH rules they interact with VAT exemption, so they are
      blocked on the same answers as Phase 3.
- [ ] Minimum-charge and price-break/tiered-rate rules, once the catalogue
      defines where they are stored.
- [ ] Wire the engine into a server action + preview UI (needs the catalogue).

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
