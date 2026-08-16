# Development Plan

Tracks implementation progress against the 15 phases in
[PROJECT_SPEC.md §55](PROJECT_SPEC.md). A phase is only marked complete when it
meets the Definition of Done in [CLAUDE.md](CLAUDE.md): schema correct,
migration works, validation exists, authorization exists, server logic works, UI
works, errors handled, tests exist, typecheck passes, lint passes, relevant
tests pass, documentation updated.

**Schema strategy:** models are added phase by phase, each with its own small,
reviewable migration — not one large upfront migration.

Last updated: 2026-08-16

---

## Design system — CMYK

The logo is a four-quadrant CMYK grid, so the interface uses the same four
process inks with press meanings. Tokens live in
[src/app/globals.css](src/app/globals.css); chart values in
[src/config/brand.ts](src/config/brand.ts).

| Ink | Role |
| --- | --- |
| **C** cyan | Primary. Actions, links, active nav, chart series 1. |
| **M** magenta | **Errors and unsuccessful transactions only.** Never an accent, never a chart series. |
| **Y** yellow | Warnings, things awaiting attention. |
| **K** key | Ink: text, borders, dark surfaces. |

Success (green) and violet are the press mixes **C+Y** and **C+M** rather than
imported hues, so the palette stays closed. Violet is a first-class token
(`--violet`), not a value reached out of the chart palette.

**The sidebar is inked from the same four.** Each navigation group carries one:
cyan (**C**), violet (**C+M**), green (**C+Y**) or key (**K**) — every colour
CMYK can make without borrowing the two that already carry a meaning. Magenta
and yellow are deliberately absent: a permanently magenta nav item would teach
people to ignore the one ink that must never be ignored, and a yellow one would
cry wolf on every page load. The mapping lives in
[src/components/layout/nav-accents.ts](src/components/layout/nav-accents.ts).

**Chart colours are computed, not chosen.** Every series colour was checked with
the dataviz validator against both surfaces — lightness band, chroma floor,
colour-blind separation, normal-vision separation, contrast. Two results shaped
the palette: key reads as *gray* when used as a series (it fails the chroma
floor), and magenta collides with dark yellow under deuteranopia. The fixed
series order is **cyan → green → violet → yellow**, chosen so adjacent slots stay
separable; cyan and violet are kept apart because they collide even for
full-colour vision. Dark mode is a separate validated set, not a flip.

Re-run before changing any of them:

```
node <dataviz-skill>/scripts/validate_palette.js "#0079D6,#1F7A45,#7B36C7,#B07D00" --mode light
node <dataviz-skill>/scripts/validate_palette.js "#2E96EC,#2E9E63,#9B6BE0,#BC8A00" --mode dark
```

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

## Phase 3 — Business configuration ✅ Complete (one business input outstanding)

The blocking answers arrived on 2026-08-13/14: **Non-VAT, 3% percentage tax**,
**Prints and Papers By Kris / P&P by K**, TIN **669-891-847-00000**, address
**P2 Bañadero, Daraga, Albay**, invoices from **BIR-printed booklets**, filing
**quarterly and annually**, and a requirement that the **rate be changeable
later**. See [BIR_REQUIREMENTS.md](BIR_REQUIREMENTS.md) for what was verified
against published rules, what is assumed, and what is still open.

The one thing still needed from the business is the **Authority to Print serial
range**. It is not a code gap — the screen to enter it exists, and invoice
numbering fails loudly until it is filled in.

**Update 2026-08-16 — acknowledgement receipts.** The business asked to issue an
**Acknowledgement Receipt** for now and to switch once it is registered for BIR
digital receipts. That is supported, with the compliance reality stated rather
than hidden:

- An acknowledgement receipt is a **supplementary document** under RR 7-2024, not
  the BIR primary sales document, and a buyer cannot claim input tax against it
  ([sources in BIR_REQUIREMENTS.md](BIR_REQUIREMENTS.md)). The dashboard, the
  settings screen and the option's own description all say so; none of them lets
  it read as an invoice.
- `TaxConfiguration.salesDocument` records which document is issued, **effective-
  dated** like the tax rate. Switching supersedes rather than edits, so a past
  quarter still reports what was genuinely issued then.
- The two documents draw from **separate numbering series**. Nothing external
  authorises `AR-000001`, so the system generates it — which is exactly why it
  is not an invoice. Sharing the invoice series would burn authorised serials on
  non-invoices and leave gaps an examiner would ask about.
- Switching to `SALES_INVOICE` re-arms the Authority to Print block: the system
  still refuses to invent a serial that is not on the printed booklet. A
  CAS/POS permit — the "digital receipt" path — is the other supported route,
  and needs no range because the system becomes the authorised issuer.

| Added 2026-08-16 | Status |
| --- | --- |
| `SalesDocumentType` enum, `tax_configurations.sales_document`, migration `20260816071018_acknowledgement_receipt` | ✅ |
| `src/lib/documents/sales-document.ts` — pure rules, labels, blocking test | ✅ |
| `issueSalesDocumentNumber` — resolves the document for *that date*, not today | ✅ |
| `changeSalesDocument` — supersedes the configuration, refuses inside a locked period | ✅ |
| Settings → *Document issued to customers*, with the supplementary warning | ✅ |
| Dashboard + header state the supplementary document in yellow, not magenta | ✅ |
| Seeded `AR-` sequence; seed default is `ACKNOWLEDGEMENT_RECEIPT` | ✅ |
| Tests: 14 unit for the document rules, 2 E2E for the switch | ✅ |
| Printing/rendering the receipt itself | ⬜ waits on the invoices module |

| Item | Status |
| --- | --- |
| `BusinessProfile`, `TaxConfiguration`, `TaxRate`, `TaxPeriod`, `DocumentSequence`, `Setting` | ✅ |
| Migration `20260813141156_business_configuration` (+ 12 hand-written CHECK constraints) | ✅ |
| `src/lib/tax/` — effective-dating, periods, percentage tax, line tax, TIN | ✅ |
| `src/lib/documents/` — concurrency-safe numbering, ATP range enforcement | ✅ |
| `src/lib/audit/` — audit writer with secret redaction | ✅ |
| `src/validations/business.ts` — Zod schemas | ✅ |
| Settings page: profile form, rate-change form, ATP booklet-range form | ✅ |
| Server actions, each with its own authorization check + audit record | ✅ |
| Percentage tax rate changeable from the UI — supersedes, never overwrites | ✅ |
| Invoice numbering refuses to invent a serial under `MANUAL_ATP` | ✅ |
| Seed: profile, tax configuration, rate history, 2026 periods, 6 sequences | ✅ |
| Tests: 225 unit across 16 files, 16 E2E | ✅ |
| Tax **configuration** editing UI — rates are editable, registration type is not | ⬜ |

**Verified:**

```
prisma migrate dev     ✅ applied; CHECK constraints reject bad rows
prisma migrate status  ✅ no drift from the hand-written SQL
prisma db seed         ✅ idempotent; never rewinds a number series
next typegen && tsc    ✅
eslint src prisma e2e  ✅
vitest run             ✅ 225 tests, 16 files, 2 projects
next build             ✅ /settings builds as Partial Prerender
playwright test        ✅ 16/16 (6 auth + 10 settings)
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
- **Invoice serials are never generated.** Invoices come from BIR-printed
  booklets, so the numbers already exist on paper under an Authority to Print.
  `issueInvoiceNumber` refuses to produce one until the authorised range is
  recorded — a generated number would not match the customer's copy. `CAS` and
  `POS` regimes are the opposite case and generate their own series;
  `requiresAuthorisedRange` is deliberately *not* the negation of
  `generatesOwnSeries`, because an unset regime is neither and must issue
  nothing.
- **Recording a booklet range never rewinds the counter.** `nextNumber` moves to
  the range start only if nothing beyond it has been issued, so re-entering an
  ATP cannot re-issue a serial already on a customer's copy.
- **The business profile is seeded but never overwritten.** Re-running the seed
  leaves an existing profile alone: the name, TIN and address print on every
  invoice, so a correction made in Settings outranks this repo.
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
- [ ] Tax *configuration* editing UI (registration type, taxpayer type, income
      tax regime). Rate changes are done; the rest of the configuration is still
      read-only and changed by seed.
- [ ] Tax period locking UI and the authorised-adjustment procedure.
- [ ] Holiday calendar for filing deadlines — weekends shift, holidays do not.
- [ ] Remaining Phase 2 debt: sign-in audit events, login rate limiting,
      password change/reset, users and roles management UI.

## Phase 4 — Customers ✅ Complete

| Item | Status |
| --- | --- |
| `Customer` model, `CustomerType` / `CustomerStatus` enums | ✅ |
| Migration `20260814052743_customers` (+ 2 CHECK constraints) | ✅ |
| `src/lib/customers/` — display names, list params, queries, write service | ✅ |
| `src/validations/customer.ts` — per-type name rules, TIN, postal code | ✅ |
| List: search, type/status filter, sortable columns, pagination, empty state | ✅ |
| Create, edit, profile page | ✅ |
| Archive / deactivate / restore, with confirmation | ✅ |
| Server-allocated customer codes (`C-00001`) | ✅ |
| Audit records for create, update and status change | ✅ |
| Tests: 283 unit across 20 files, 25 E2E (9 for customers) | ✅ |
| Order history, invoices, payments, outstanding balance on the profile | ⬜ blocked on those modules |

**Verified:**

```
prisma migrate status  ✅ no drift
next typegen && tsc    ✅
eslint src prisma e2e  ✅
vitest run             ✅ 283 tests, 20 files
next build             ✅ all four customer routes are Partial Prerender
playwright test        ✅ 25/25
```

**Decisions made in this phase:**

- **Customers are archived, never deleted.** Orders and invoices will reference
  them, and deleting one would orphan a financial record. `ARCHIVED` hides a
  customer from the default list while every document pointing at them stays
  intact; the UI offers no delete at all.
- **Codes come from the same allocator as documents.** `DocumentType.CUSTOMER`
  reuses `issueDocumentNumber`, so two cashiers adding a customer at the same
  moment cannot collide. Adding a second numbering mechanism would have been the
  easier change and the wrong one.
- **List state lives in the URL, not in client state.** Search, filters, sort
  and page are query parameters, so a view can be bookmarked and shared, the
  back button works, and the list stays a server component. The parser treats
  the query string as hostile: an unknown sort column falls back to `name`
  rather than reaching the database, and the page size is clamped.
- **"Sort by name" orders by company *and* person columns** with `nulls: "last"`,
  because a row is named by whichever it has. Sorting on one column alone would
  scatter half the list.
- **The type selector drives which name fields are required**, but every field
  stays submittable — a sole proprietor legitimately has both a personal and a
  business name. The server re-validates the combination regardless of what the
  form showed.
- **The profile page shows no figures it cannot compute.** Total orders, sales
  and outstanding balance wait for the modules that produce them, consistent
  with the dashboard's refusal to show placeholder numbers.

**Follow-ups deferred:**

- [ ] Customer summary figures (total orders, sales, paid, outstanding, last
      order/payment) once orders and invoices exist.
- [ ] Files and per-customer attachments (Phase 19 in the spec's module list).
- [ ] Full-text or trigram search. Current search is `ILIKE %term%`, which does
      not use an index — fine at this size, worth revisiting in the thousands.
- [ ] Merging duplicate customers.

## Phase 5 — Catalog and pricing ✅ Complete

The pricing engine was built ahead of the catalogue deliberately: it is pure and
takes the tax rate and category as *input*, so it did not depend on the
business-configuration answers that were blocking Phase 3. The catalogue then
landed on top of it, and `quoteProductLine` now joins the two.

| Catalogue item (added after the engine) | Status |
| --- | --- |
| `Category`, `Product`, `ProductPrice` + `ProductType` enum | ✅ |
| `PricingType`, `TaxCategory`, `LengthUnit` promoted to database enums | ✅ |
| Migration `20260814055626_catalog` (+ 7 CHECK constraints) | ✅ |
| `src/lib/effective.ts` — effective-dating shared by tax rates and prices | ✅ |
| `src/lib/catalog/` — queries, write service, quote bridge, labels, list params | ✅ |
| `src/validations/product.ts` — separate create / edit / price-change schemas | ✅ |
| List: search, category/type/status filter, sortable columns, pagination | ✅ |
| Create, edit, detail page with price history, dated price changes | ✅ |
| Seeded 8 default categories | ✅ |
| Category management UI | ⬜ seeded; no screen yet |

**Catalogue decisions:**

- **A product has no price column.** `ProductPrice` is the only price, and the
  current one is the row with no end date. A denormalised copy on `Product`
  would be a second source of truth for a financial value, and the two would
  drift. The cost is a join on every list query — nothing at this size.
- **Prices are never edited.** Changing one closes the current row on the day the
  new one starts, exactly as tax rates work — the same `supersedePatch`, now
  promoted to `src/lib/effective.ts` and shared by both. A quote from last month
  stays explicable, satisfying PROJECT_SPEC.md §6.
- **"Edit product" and "change price" are different schemas.**
  `productDetailsSchema` has no price field and is strict, so even sending the
  key is rejected. One combined form would invite someone to "correct" a price
  and silently rewrite the basis of past quotes.
- **The pricing vocabulary now lives in the schema.** `PricingType`,
  `TaxCategory` and `LengthUnit` are Prisma enums; the engine's constant arrays
  are declared `satisfies` the generated types, and a test asserts they are
  exhaustive. Previously a typo in either place would have gone unnoticed.
- **`src/lib/catalog/labels.ts` carries no runtime imports.** A client component
  importing `@/lib/pricing` pulled the Prisma client — and therefore
  `node:module` — into the browser bundle, which Turbopack rejects outright. The
  labels module uses type-only enum imports, erased at build.
- **`quoteProductLine` will not accept a price.** It takes a product and
  measurements, loads the price and tax configuration in force on that date, and
  refuses to quote an inactive or unpriced product. This is the only path a sale
  price should come from.
- **A minimum charge replaces the calculated subtotal**, with discount and tax
  recalculated on top, and the derivation records that it applied.

**Catalogue follow-ups deferred:**

- [ ] Category management UI (create, rename, reorder, deactivate).
- [ ] Sorting the list by price sorts the current page in memory, because the
      price is on a related row. Correct within a page, wrong across pages —
      needs a raw query or a current-price view once the catalogue grows.
- [ ] Product variants; price breaks / tiered rates; margin reporting from cost.

---

### The pricing engine (built first)

| Item | Status |
| --- | --- |
| `src/lib/money.ts` — Decimal parsing, centavo rounding, peso formatting | ✅ |
| `src/lib/pricing/` — all 8 pricing types, unit conversion, discounts, tax | ✅ |
| Cart aggregation with per-tax-category breakout (`calculatePriceTotals`) | ✅ |
| `src/validations/pricing.ts` — Zod boundary schema (strict, unknown keys rejected) | ✅ |
| Tests: 64 unit tests when built (317 total across the project now) | ✅ |
| `Product`, `ProductVariant`, `ServiceOption`, price history models | ⬜ |
| Catalogue CRUD, authorization (`products.*`), UI | ⬜ |

**Verified:**

```
next typegen && tsc --noEmit   ✅
eslint src                     ✅
prisma validate                ✅
vitest run                     ✅ (317 tests project-wide as of Phase 5)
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

## Phase 6 — Materials and inventory ✅ Complete

Ledger-based; every mutation inside a transaction.

| Item | Status |
| --- | --- |
| `Material`, `InventoryMovement` + `MaterialUnit`, `InventoryMovementType` enums | ✅ |
| Migration `20260815131004_materials_inventory` (+ 8 CHECK constraints) | ✅ |
| `src/lib/inventory/movements.ts` — pure ledger rules, no database | ✅ |
| `src/lib/inventory/service.ts` — transactional writes with row locking | ✅ |
| `src/lib/inventory/queries.ts` — balances from one grouped query | ✅ |
| `src/lib/inventory/labels.ts` — client-safe display labels | ✅ |
| `src/validations/material.ts` — material, movement and reversal schemas | ✅ |
| List with search, status and low-stock filters; create, edit, detail | ✅ |
| Movement form (positive amounts only) and reversal dialog | ✅ |
| Dashboard "Materials" tile showing the low-stock count | ✅ |
| Seeded 12 starter materials (no opening stock) | ✅ |
| `e2e/inventory.spec.ts` — 10 scenarios | ✅ |
| Stock consumed automatically by orders/POS | ⬜ Phase 8/9 |
| Purchase receiving from a purchase order | ⬜ Phase 7 |

**Verified:**

```
tsc --noEmit         ✅
eslint .             ✅
vitest run           ✅ 348 tests across 25 files
next build           ✅
playwright test      ✅ 45 tests
```

**Inventory decisions:**

- **The sign is derived from the movement type, never supplied by the caller.**
  `signedQuantity` maps each type to a fixed direction and returns `+5` or `-5`
  from a positive amount. The movement form has no signed-quantity input and
  `movementSchema` rejects a negative amount outright, so a purchase cannot be
  keyed in as a deduction. `ADJUSTMENT` is the one type that asks which way, and
  it also demands a reason.
- **There is no stock column.** On-hand is `SUM(quantity)` over the ledger, the
  same call made for product prices in Phase 5. A cached balance would be a
  second source of truth for a physical count, and the two would drift.
- **Every write locks the material row first.** `SELECT id FROM materials … FOR
  UPDATE` inside the transaction, then read the balance, then insert. Without the
  lock two concurrent withdrawals both read the old balance and stock goes
  negative — the classic oversell.
- **Stock cannot go below zero.** An outward movement larger than the balance is
  refused with the actual figure ("Only 560.00 in stock; cannot remove
  999999.00") rather than clamped, and the database backs this up with CHECK
  constraints on direction, so a bad write outside the service still fails.
- **Corrections are reversals, not edits or deletes.** A reversal is a new row
  mirroring the original; both stay visible and net to zero, with `reversalOfId`
  unique so nothing can be reversed twice. Reversing an inbound movement can
  itself fail for insufficient stock — the stock may already have been used.
- **Reason is required for `ADJUSTMENT`, `DAMAGE` and `WASTAGE`.** Enforced in
  the pure rules, in the Zod schema and by a database CHECK. Stock leaving
  without an explanation is how shrinkage hides.
- **Receiving and removing are different permissions.** `inventory.receive`
  covers inbound, `inventory.adjust` covers anything that reduces the count,
  because that is the direction worth controlling. The permission is chosen from
  the parsed movement, not from a form field.
- **Opening stock is a movement, not a starting number.** Creating a material
  with an opening quantity writes an `INITIAL_STOCK` row in the same
  transaction, so the very first figure already has a ledger entry. The edit
  form has no quantity field at all.
- **`recordMovement` takes a `Db`, not the client.** It accepts either the
  Prisma client or a transaction handle, so POS can consume stock inside the
  same transaction that creates the order, invoice and payment.
- **Labels moved to `src/lib/inventory/labels.ts`** for the same reason as
  Phase 5's catalogue labels: the material form is a client component, and
  importing `movements.ts` pulled Prisma — and `node:module` — into the browser
  bundle, which Turbopack rejects.
- **The seed creates materials but no stock.** A balance nobody counted is worse
  than no balance, and the quantity would be unattributable in the ledger.

**Inventory follow-ups deferred:**

- [ ] `SALE` and `PRODUCTION_USAGE` raised automatically by orders and POS.
- [ ] `PURCHASE` raised from receiving a purchase order (Phase 7).
- [ ] Bill of materials — which materials a product consumes, and how much.
- [ ] Stock valuation (FIFO/weighted average). `unitCost` is stored per movement
      so this is possible; nothing computes it yet.
- [ ] Multiple locations. `TRANSFER_IN`/`TRANSFER_OUT` exist as types but there
      is no location model, so today they only record that stock moved.
- [ ] Ledger pagination — the detail page shows the latest 100 movements.

## Phase 7 — Suppliers and purchasing ✅ Complete

| Item | Status |
| --- | --- |
| `Supplier`, `PurchaseOrder`, `PurchaseOrderItem` + `PurchaseOrderStatus` enum | ✅ |
| `SUPPLIER` added to `DocumentType`, with a seeded `S-` sequence | ✅ |
| Migration `20260816020904_suppliers_purchasing` (+ 11 CHECK constraints) | ✅ |
| `src/lib/purchasing/orders.ts` — pure totals, status machine, receipt planner | ✅ |
| `src/lib/purchasing/service.ts` — transactional writes, receiving through the ledger | ✅ |
| `src/lib/purchasing/queries.ts`, `labels.ts` | ✅ |
| `src/validations/supplier.ts`, `src/validations/purchase-order.ts` | ✅ |
| Suppliers: list, create, edit, detail with purchase history | ✅ |
| Purchase orders: list with filters, create, edit (draft only), detail | ✅ |
| Send to supplier, receive (full and partial), cancel with a reason | ✅ |
| Dashboard purchasing panel — open orders and active suppliers | ✅ |
| `e2e/purchasing.spec.ts` — 11 scenarios | ✅ |
| Supplier payments / accounts payable | ⬜ Phase 10 |
| Receiving against a delivery-note number, or partial-line pricing | ⬜ |

**Verified:**

```
tsc --noEmit         ✅
eslint .             ✅
vitest run           ✅ 394 tests across 27 files
next build           ✅
playwright test      ✅ 57 tests (against the production build)
```

**Purchasing decisions:**

- **Receiving is the only thing that moves stock, and it does so through the
  Phase 6 ledger.** `receivePurchaseOrder` calls `recordMovement` with the same
  transaction handle, writing one `PURCHASE` movement per line with
  `referenceType`/`referenceId` pointing back at the order. There is no second
  code path that increments a quantity, so every unit in stock is traceable to
  the receipt that brought it in.
- **A receipt is one transaction.** Line quantities, stock movements, the
  material's latest cost and the order status all commit together. A rejected
  line — an over-receipt, a missing material — rolls the whole delivery back, so
  stock can never reflect a receipt the paperwork does not.
- **Totals are computed, never accepted.** `calculateOrderTotals` prices the
  lines from quantity × unit cost; `purchaseOrderSchema` is strict and has no
  subtotal, tax or total field at all, so sending one is an error rather than
  something quietly ignored. The form shows a running total, but it is labelled
  as an estimate and computed in floating point precisely because it is not the
  authoritative number.
- **The subtotal is the sum of the *rounded* lines.** Rounding each line to
  centavos and then summing means the printed lines always add up to the printed
  subtotal — the same rule the pricing engine follows for invoice lines.
- **Over-receipt is refused three times over:** in the pure `planReceipt`, in
  the service, and by a CHECK constraint on `received_quantity <= quantity`. It
  is the failure that quietly inflates stock, and it is easy to cause by booking
  the same delivery in twice.
- **`RECEIVED` and `CANCELLED` are terminal, and only a `DRAFT` is editable.**
  Reopening a received order, or changing what was ordered after a receipt,
  would let the paperwork disagree with the ledger; the ordered quantity could
  even drop below what has already arrived.
- **Cancelling never unwinds received stock.** Those movements record goods that
  physically arrived. The cancellation dialog says so, and cancelling only stops
  the rest being expected.
- **Input tax is zero and there is no field for it.** The shop is non-VAT, so
  VAT a supplier charges is not creditable and is simply part of what the
  material cost. Splitting it out would imply a credit that cannot be claimed.
  The `tax_total` column exists for the day the registration changes.
- **Receiving is its own permission.** `purchases.receive` covers booking a
  delivery in; `purchases.create` covers committing the shop to an order. The
  person unpacking the boxes is not necessarily the person who may place orders.
- **Concurrent receipts serialise on the order row.** `lockOrder` takes
  `SELECT ... FOR UPDATE` before reading line quantities — without it, two
  deliveries booked at the same moment both read the same `receivedQuantity` and
  both pass the over-receipt check.
- **No supplier balance is shown.** What a supplier is owed depends on supplier
  payments, which do not exist yet. The detail page shows "purchased to date"
  and says explicitly that it is not an amount owed — a figure derived from
  order totals alone would read like accounts payable and be wrong the moment
  anything is paid.
- **The seed creates no suppliers.** Unlike materials, a supplier is a real
  named business; inventing "ABC Printing Supplies" would put a fictional vendor
  into the shop's own purchase records.

**Purchasing follow-ups deferred:**

- [ ] Supplier payments, accounts payable and supplier statements (Phase 10).
- [ ] Receiving against a supplier delivery-note or invoice number, so a receipt
      can be matched to the paper that came with it.
- [ ] Correcting a receipt from the purchase order screen. Today the correction
      is a reversal on the material's ledger, which leaves `received_quantity`
      on the line unchanged — deliberate for now (the goods did arrive and were
      then returned/written off), but a genuine mis-key deserves a proper
      unwind.
- [ ] Purchase order printing / emailing to the supplier.
- [ ] Landed cost — freight and handling spread across the lines.
- [ ] Pagination on the purchase order list, which currently takes the newest
      200.

## Phase 8 — Orders and production ✅ Complete

| Item | Status |
| --- | --- |
| `Order`, `OrderItem`, `OrderStatusHistory` + `OrderSource` / `OrderStatus` / `OrderPriority` / `DiscountType` enums | ✅ |
| Migration `20260816074219_orders_production` (+ 11 CHECK constraints) | ✅ |
| `src/lib/orders/status.ts` — the transition machine, pure and exhaustively tested | ✅ |
| `src/lib/orders/service.ts` — server-priced writes, row-locked status changes | ✅ |
| `src/lib/orders/queries.ts`, `labels.ts` | ✅ |
| `src/validations/order.ts` — order, status-change and schedule schemas | ✅ |
| `listSellableProducts` — catalogue picker that excludes unpriced products | ✅ |
| Orders: list with filters, create, edit (quote only), detail with history | ✅ |
| Status controls offering only legal moves, with reasons where required | ✅ |
| Hold and resume, returning the job to where it was held from | ✅ |
| Production board — a column per shop-floor status, rush and overdue marked | ✅ |
| Dashboard order panel replacing the "not built yet" placeholder | ✅ |
| `e2e/orders.spec.ts` — 13 scenarios | ✅ |
| Material consumption from a bill of materials | ⬜ needs a BOM model |
| Payments driving `PENDING_PAYMENT` → `DEPOSIT_PAID` → `PAID` | ⬜ Phase 10 |

**Verified:**

```
tsc --noEmit         ✅
eslint .             ✅
vitest run           ✅ 423 tests across 28 files
next build           ✅
playwright test      ✅ 69 tests (against the production build)
```

**Order decisions:**

- **The money is computed, never accepted.** The form posts a product and
  measurements. `quoteProductLine` loads the catalogue price in force and the
  tax treatment that applied, `calculatePriceTotals` aggregates, and the result
  is what gets written. `orderSchema` has no price, subtotal or total field at
  all, so sending one is an error rather than something quietly ignored. The
  form's running total is labelled an estimate and computed in floating point
  *precisely because* it is not the authoritative number.
- **Every line stores what was true when it was placed** — price, measurements,
  billable units, tax category and rate, and the pricing engine's derivation
  steps. A catalogue price change must never alter what a past order says it
  charged (PROJECT_SPEC.md §16). Editing a quote re-prices from the catalogue,
  because an edit is a fresh statement of what is being bought.
- **There is no `amount_paid` or `balance` column.** What has been paid is the
  sum of the payments against an order, and a cached copy would be a second
  source of truth for money — the same call already made for stock and for
  product prices. The detail page says so rather than showing a zero balance
  that looks like a real figure.
- **Transitions live in one pure module.** `TRANSITIONS` is the specification;
  the UI offers only what it allows and the server re-checks every move. The
  edges that are easy to get wrong are deliberate: quality check can go back to
  printing (a failed check means a reprint, and if the system forbids it the
  shop works around the system), paid can skip design for print-ready work, and
  a completed order can only be refunded.
- **`CANCELLED` and `REFUNDED` are terminal, and only a quote is editable.**
  Correcting either is a new order, not a rewind — the invoices and payments
  that will hang off them have to stay true.
- **Cancelling, holding and refunding require a reason**, enforced by the status
  machine rather than by the form, and backed by a CHECK that a cancelled order
  carries both a timestamp and a non-blank reason.
- **A hold remembers where it came from.** `OrderStatusHistory.fromStatus` is
  what makes resuming exact: a job held during quality check goes back to
  quality check, read from its own history, not to a default the UI picked.
- **Status changes lock the order row.** Without it two people moving the same
  job at once both read the old status, both pass the transition check, and the
  history claims two different things happened next.
- **The board is read-only.** Moving a job happens on its own page, where only
  the legal moves are offered and a hold or cancellation can capture its reason
  — a drag-and-drop board would have to either skip that or interrupt mid-drag.
- **Board columns share the width, and only scroll when they cannot.**
  `minmax(15rem, 1fr)` means a wide monitor shows the whole floor with no
  scrollbar while a laptop keeps the columns readable and scrolls. They stay in
  a row rather than wrapping, because the columns are a pipeline and a wrapped
  pipeline stops reading left-to-right. Each column is a card of equal height,
  so an empty stage reads as an empty stage rather than as a hole in the page;
  rush and overdue jobs are marked with a coloured left edge rather than a fill,
  so a column of them stays legible.
- **No orders are seeded.** An order is a transaction; seeding fake ones would
  put fictional sales into the shop's books.

**Order follow-ups deferred:**

- [ ] Consuming materials when a job is printed. This needs a bill of materials
      (which materials a product uses, and how much) — the ledger side is ready
      and `recordMovement` already accepts a transaction handle.
- [ ] Payments moving the status automatically, and the outstanding balance.
- [ ] Custom, non-catalogue lines. `OrderItem.productId` is already nullable and
      the snapshot columns carry everything such a line would need.
- [ ] Order-level discounts (senior citizen / PWD), which interact with VAT
      exemption and are blocked on the same answers as Phase 3.
- [ ] File attachments — customer artwork against an order.
- [ ] Pagination on the order list, which currently takes the newest 200.

## Phase 9 — POS ✅ Complete (one step of the flow outstanding)

| Item | Status |
| --- | --- |
| `SalesDocument`, `Payment` + `PaymentMethod` / `PaymentStatus` enums | ✅ |
| Migration `20260816082844_pos_payments` (+ 5 CHECK constraints) | ✅ |
| `src/lib/pos/checkout-rules.ts` — settlement maths, pure and tested | ✅ |
| `src/lib/pos/checkout.ts` — the whole sale in one transaction | ✅ |
| `src/validations/pos.ts` — cart and tender schemas, no prices | ✅ |
| POS terminal: search, cart, measurements, customer, split payment | ✅ |
| Cart summary — subtotal, discount, tax, total, applied, balance, change | ✅ |
| Per-line discount at the counter, percentage or pesos | ✅ |
| Document issuance through `sequenceFor` — its own series, not the invoice one | ✅ |
| Printable receipt carrying the notice as issued, with void | ✅ |
| Sales list and today's takings by method | ✅ |
| Seeded shared walk-in customer | ✅ |
| `e2e/pos.spec.ts` — 10 scenarios, including the flow CLAUDE.md names | ✅ |
| **Stock validation and consumption** | ⬜ blocked on a bill of materials |
| Refunds | ⬜ Phase 10 |

**Verified:**

```
tsc --noEmit         ✅
eslint .             ✅
vitest run           ✅ 443 tests across 29 files
next build           ✅
playwright test      ✅ 79 tests (against the production build)
```

**The one step of CLAUDE.md's POS flow that is missing.** The documented order is
*validate cart → load authoritative products/prices → calculate totals on the
server → **validate stock** → create order → create order items → create the
document → create payments → **create inventory movements** → create audit
events → commit.* Everything except the two stock steps is implemented. Those
two need to know which materials a product consumes and how much, and there is
no bill of materials: `Product.trackInventory` exists but has nothing to point
at, because a product and a material are different things with no link between
them. Rather than invent one inside the checkout, the steps are left out and
recorded here. The ledger side is ready — `recordMovement` already takes a
transaction handle precisely so a sale can deduct stock inside its own
transaction.

**POS decisions:**

- **The table is `sales_documents`, not `invoices`.** The business currently
  issues an Acknowledgement Receipt, which is explicitly *not* a BIR sales
  invoice. A table called `invoices` full of things that are not invoices is
  the exact mislabelling the rest of the system avoids. `documentType` records
  which was issued and the number comes from that type's own series.
- **Overpayment is refused, not absorbed.** ₱2,000 keyed against an ₱1,800 sale
  is either a mistype or cash tendered, and change is not a payment — recording
  it would book ₱200 of revenue the shop never earned. The terminal shows change
  from what was handed over; only the applied amount is stored.
- **A deposit is a deposit.** A part-paid sale lands the order in
  `DEPOSIT_PAID`, not `PAID`, because the shop floor needs to know which it is
  looking at before it starts work.
- **Money that lands elsewhere needs a reference.** GCash, Maya, bank, card and
  the marketplace methods all require one: cash is in the drawer and is its own
  evidence, but a transfer nobody recorded a reference for cannot be matched
  against the statement, which is when the discrepancy becomes a problem.
- **The document number is issued last, inside the transaction.** A rolled-back
  sale returns its serial rather than leaving a gap — and under a BIR-authorised
  range, a gap is something an examiner asks about. Pricing happens *before* the
  transaction opens so a quoting failure never holds a serial.
- **The notice is copied onto the document, not referenced.** A reprint has to
  match the paper the customer was handed, even after the configuration moves on.
- **Documents are voided, never deleted**, and voiding a document voids its
  payments in the same transaction. The number stays issued.
- **Today's takings exclude voided payments.** That money is not in the drawer,
  and a till figure that includes it will not reconcile at close.
- **A zero-value sale needs no payment.** A free reprint still has to produce a
  document. The rule lives in `settle` rather than the schema, because whether a
  payment is required depends on the total — which only the server knows.
- **One shared walk-in customer, seeded.** Every sale needs a customer for its
  document, and a throwaway customer row per counter sale would fill the
  customer list with noise nobody can use.
- **A walk-in can still be named, without becoming a customer.** Optional name,
  contact number and address are captured at the counter and snapshotted onto
  the sales document (`buyer_name` / `buyer_phone` / `buyer_address`), which is
  the document that has to identify its buyer. It creates no customer record —
  that is the point of the shared row — and the fields are offered *only* for a
  walk-in: for a named customer the record is authoritative, and letting the
  counter type a different name onto a financial record would be a quiet way to
  misidentify a buyer. The receipt, the sales list and the order all prefer the
  name given over "Walk-in customer", and the sales search matches it.
- **The cart shows subtotal, discount, tax and total** (PROJECT_SPEC.md §19).
  Tax reads ₱0.00 under the current registration, and that is the correct
  figure rather than a missing one — the percentage tax is the seller's own tax
  on gross sales and never appears on a customer's line. The rate is *resolved
  by the server* and passed in, so if the business ever registers for VAT the
  preview follows the configuration instead of needing an edit.
- **Change is always shown, even at zero.** A blank line where a figure belongs
  reads as a missing figure, and the cashier is counting money out of a drawer.
- **Change falls out of the cash figure — there is no separate tendered box.**
  The cashier keys what the customer handed over and the terminal applies only
  the part that settles the sale, showing the rest as change. Cash is the *only*
  method allowed to exceed what is owed: a transfer cannot produce change, so an
  overpaid GCash amount is passed through untouched and the server refuses it as
  the data-entry error it is. What reaches the server is always the applied
  amount, never the note.
- **The cart is a table with a per-row edit control**, so a long sale reads as a
  list rather than a stack of forms. A row that still needs measurements opens
  itself when added and says what is missing — hiding a required field behind an
  icon is how a sale reaches the server missing the one thing it cannot be
  priced without.
- **The cart sits under the product grid, not beside it.** Adding a line and
  then correcting its measurements is one downward glance rather than a jump
  across the screen, and the cart grows with the sale instead of scrolling
  inside a fixed box. The money column on the right is **sticky**, so the total,
  the payment and the complete button stay in view however long the cart runs —
  a cashier should never scroll back up to take payment.

`vitest run` ✅ 443 tests · `playwright test` ✅ 87 tests

**POS follow-ups deferred:**

- [ ] Bill of materials, and with it the stock validation and consumption steps.
- [ ] Refunds — their own records, never an edit to the original payment
      (PROJECT_SPEC.md §22).
- [ ] Recording a later payment against a deposit-paid order, from the order
      page rather than the terminal.
- [ ] Custom, non-catalogue lines at the counter. `OrderItem.productId` is
      already nullable.
- [ ] Keyboard shortcuts and a barcode/SKU scan-to-add path.
- [ ] Thermal-printer formatting. The receipt prints from the browser today.

## Phase 10 — Finance ✅ Complete

| Item | Status |
| --- | --- |
| `Refund`, `Expense` + `ExpenseCategory` enum; `REFUND` / `EXPENSE` sequences | ✅ |
| Migration `20260816101012_finance_refunds_expenses` (+ 4 CHECK constraints) | ✅ |
| `src/lib/finance/settlement.ts` — balance, payment and refund rules, pure | ✅ |
| `src/lib/finance/service.ts` — row-locked writes, status follow-on | ✅ |
| `src/lib/finance/queries.ts`, `labels.ts` | ✅ |
| `src/validations/finance.ts` — payment, refund, void and expense schemas | ✅ |
| Record a payment against an existing order; deposit → balance → settled | ✅ |
| Refunds as their own numbered records, partial and full | ✅ |
| Void a payment (money that never arrived) | ✅ |
| Expenses: list with category totals and date range, create, edit | ✅ |
| Payments page: received, refunded, and what is still owed | ✅ |
| `e2e/finance.spec.ts` — 11 scenarios | ✅ |
| Accounts-receivable **aging** (30/60/90) | ⬜ needs invoice due dates |
| Accounts payable against purchase orders | ⬜ |

**Verified:**

```
tsc --noEmit         ✅
eslint .             ✅
vitest run           ✅ 475 tests across 30 files
next build           ✅
playwright test      ✅ 99 tests (against the production build)
```

**Finance decisions:**

- **A balance is derived, never stored.** Paid is the sum of completed payments;
  outstanding is the total less paid, plus anything refunded. Same call as stock
  from its ledger and price from its history — a cached copy would be a second
  source of truth for money.
- **A refund puts money back on the customer's side.** Refunding ₱500 of a
  settled ₱1,800 order leaves ₱500 outstanding: the sale still stands for its
  total and money has gone back. If the shop meant to cancel the sale instead,
  that is a void, not a refund.
- **A refund is never an edit to the payment it answers to.** Its own table, its
  own `RF-` number, its own reason and approver. Netting it off the original
  would destroy the record that money went out as well as in
  (PROJECT_SPEC.md §22).
- **Void and refund mean different things, and the system keeps them apart.** A
  void says the payment never happened — a mistyped amount, a transfer that
  bounced. A refund says it happened and was reversed. Voiding a payment that
  has been refunded is refused outright.
- **Overpayment is refused against an existing order too**, with the same words
  as the counter: change is not a payment. A payment cannot exceed what is
  outstanding, and a refund cannot exceed what is actually being held.
- **Money and production are different axes.** `statusAfterPayment` moves an
  order only while it is still in the payment stages. A job that has reached the
  shop floor and then settles its balance stays exactly where it is — promoting
  it to PAID would throw away its place in the queue and tell the printer the
  job had gone backwards. Only a *full* refund makes an order REFUNDED.
- **Paying a quote records both hops.** QUOTE → PENDING_PAYMENT → PAID, two
  history rows, because that is literally what happened. Jumping straight from
  QUOTE to PAID would leave a trail nobody can reconstruct.
- **Payments lock the order row.** Reading the balance and then inserting a
  payment is a read-modify-write; without the lock two people settling the same
  order at once both see the same outstanding figure and both pass the
  overpayment check.
- **Expenses are edited, never deleted.** An expense that was recorded and then
  vanished is a hole in the books. The audit record carries the before and after
  so the correction itself is visible.
- **Receivables report what is owed, not how late it is.** Aging by 30/60/90
  days needs a due date per invoice, which the sales document does not carry —
  so the page says so rather than inventing a bucket.

**Finance follow-ups deferred:**

- [ ] Invoice due dates, and with them accounts-receivable aging
      (PROJECT_SPEC.md §25).
- [ ] Accounts payable — what is owed to suppliers against purchase orders
      (§26). The purchase-order side is built; supplier payments are not.
- [ ] Refund → inventory return. Giving money back for goods that came back
      should raise a `RETURN` movement; that needs the bill of materials the POS
      stock steps are also waiting on.
- [ ] Expense attachments (a photo of the receipt), which wait on the files
      module.
- [ ] Cash-flow and income statements — Phase 11 reporting.

## Phase 11 — Reports ✅ Complete

| Item | Status |
| --- | --- |
| `src/lib/reports/range.ts` — Manila-correct day/month/quarter/year windows | ✅ |
| `src/lib/reports/aggregate.ts` — sales, collections, expenses, profit estimate | ✅ |
| `src/lib/reports/queries.ts` — the reads, with the basis of each figure fixed | ✅ |
| `/reports` — period switcher, previous/next, and seven panels | ✅ |
| Sales: gross, discounts, tax, net; by source, by tax category, top products | ✅ |
| Collections: received, refunded, net, by method | ✅ |
| Expenses: total, by category | ✅ |
| Estimated profit, labelled as an estimate with its basis spelled out | ✅ |
| Tests: 36 unit across 2 files, 9 E2E | ✅ |
| CSV/PDF export | ⬜ |
| Inventory valuation and movement reports (PROJECT_SPEC.md §28) | ⬜ |
| Customer reports (§29) | ⬜ |

**Verified:**

```
tsc --noEmit         ✅
eslint .             ✅
vitest run           ✅ 511 tests across 32 files
next build           ✅
playwright test      ✅ 108 tests (against the production build)
```

**Report decisions:**

- **Sales and collections are different questions, and the page says which is
  which.** Sales come from the documents *issued* in the period; collections
  from the payments *received* in it, less refunds processed in it. A deposit
  taken in July against a job invoiced in August belongs to July's collections
  and August's sales. Blurring the two is how a shop convinces itself it is
  doing better or worse than it is.
- **Period boundaries are Manila instants, not UTC midnights.** A sale at 00:30
  on the 1st Manila time happened at 16:30 UTC on the last day of the previous
  month; a range built from UTC midnights files it in the wrong period — an
  error nobody finds until a return has been filed. Four tests exist purely for
  those boundaries.
- **Month, quarter and year defer to `periodContaining`**, the same resolver the
  tax periods use, so a report and a return for the same quarter always cover
  exactly the same days — including under a fiscal year that does not start in
  January.
- **Voided documents and voided payments are excluded.** A voided document is a
  sale that did not happen; counting it would overstate revenue *and* the
  percentage tax due on it.
- **Estimated profit is labelled as an estimate, with its basis stated.** An
  order line snapshots the price it charged but not the cost it consumed, so
  cost of sales reaches back to the effective-dated catalogue cost that applied
  on the day of the sale. It ignores wastage, labour and rework, and when any
  sold line had no cost recorded the page says the figure is a floor rather than
  an estimate. PROJECT_SPEC.md §27 requires management estimates to be
  distinguishable from accounting figures; this is that.
- **Tax on lines shows nil, and says why.** Under the non-VAT registration the
  percentage tax is the seller's own and never appears on a customer's line, so
  zero is the correct figure rather than a missing one.

**Report follow-ups deferred:**

- [ ] CSV export, then PDF. The figures are all derived, so export is a
      presentation layer over what already exists.
- [ ] Inventory reports — valuation, movements, usage, wastage (§28). The ledger
      carries `unitCost` per movement, so valuation is derivable.
- [ ] Customer reports — spend, frequency, outstanding (§29).
- [ ] Comparison against the previous period, and a trend line. The range
      helpers already answer "the same period, shifted".
- [ ] Cost of sales from what was actually consumed, which needs the bill of
      materials the POS stock steps are also waiting on.

## Phase 12 — BIR-ready reporting ✅ Complete (2551Q)

Requirements were verified before implementing, per CLAUDE.md. The form's line
names and ATC are recorded in [BIR_REQUIREMENTS.md](BIR_REQUIREMENTS.md) with
their sources and the date checked — **including the caveat that the BIR's own
guidelines PDF could not be parsed**, so the line names come from secondary
sources and must be re-checked against the form before the first filing.

| Item | Status |
| --- | --- |
| `src/lib/bir/return-2551q.ts` — the worksheet, pure and tested | ✅ |
| `ATC PT 010`, taxable amount → tax due → credits → penalties → payable | ✅ |
| `findBlockers` — every reason a return cannot be produced, reported together | ✅ |
| `src/lib/bir/queries.ts` — gross sales on the same basis as `/reports` | ✅ |
| `/bir` — quarter and year picker, worksheet, deadline, taxpayer, document list | ✅ |
| Tests: 20 unit, 10 E2E | ✅ |
| Annual summary / 1701Q / 1701A | ⬜ blocked on the income tax regime |
| Creditable withholding (BIR Form 2307) | ⬜ nothing records one yet |
| Period locking from this screen | ⬜ the model supports it; no control yet |

**Verified:**

```
tsc --noEmit         ✅
eslint .             ✅
vitest run           ✅ 531 tests across 33 files
next build           ✅
playwright test      ✅ 117 tests (against the production build)
```

**BIR decisions:**

- **It is a worksheet, and the page says so on every visit.** The figures are
  prepared so they can be checked and keyed into eBIRForms or handed to the
  accountant. Nothing is transmitted to the BIR, and the application must never
  imply otherwise (CLAUDE.md — "Do not claim automatic BIR filing").
- **Gross sales use the same basis as `/reports`** — documents issued in the
  quarter, voided ones excluded. If a report and a return for the same quarter
  disagreed, neither would be trustworthy.
- **Everything resolves as of the period, not as of today.** The configuration
  and the rate are read as they stood on the quarter's last day, so a return for
  an earlier quarter computes under the rules that applied to it.
- **A period with no configuration in force computes nothing**, and says why.
  The seeded configuration starts 2026-01-01; asking for 2022 explains rather
  than guessing a regime that never applied. A figure produced under a
  configuration that never existed is worse than no figure — someone would key
  it in.
- **Every blocker is shown at once**, not the first one. Someone who fixes one
  problem and then discovers another is worse served than someone who sees all
  of them together.
- **The unrecorded income tax regime is a warning on every figure**, because
  electing the 8% option is *in lieu of* percentage tax and would mean no 2551Q
  is due at all.
- **An overpayment is reported as a negative, not clamped.** The form has a line
  for it, and hiding it would lose a real asset the business can carry forward.
- **Holidays are not tracked, and the page admits it.** Weekend deadlines are
  shifted to the next working day; a declared holiday is not something this
  system knows, and implying a date it cannot know would be worse than the gap.

**BIR follow-ups deferred:**

- [ ] **Income tax regime** — still needed from the business. It decides whether
      a 2551Q is due at all.
- [ ] Annual returns (1701Q / 1701A / 1701), which depend on that answer.
- [ ] Creditable percentage tax withheld — needs BIR Form 2307 records, which
      nothing in the system captures yet.
- [ ] Locking a filed period from this screen. `TaxPeriod` already carries
      `LOCKED` with who locked it and when; only the control is missing.
- [ ] Export of the quarter's document list as the sales book a BIR examiner
      would ask for.
- [ ] Re-check the line names against the BIR's own 2551Q guidelines before the
      first real filing — the PDF could not be parsed here.

## Phase 13 — Security and audit hardening ✅ Complete

| Item | Status |
| --- | --- |
| Sign-ins audited — success and failure, with the reason and IP | ✅ |
| `src/lib/auth/rate-limit.ts` — sign-in throttling, pure and tested | ✅ |
| Throttle wired into `authorize`, checked before the password is compared | ✅ |
| `/audit` — filterable, paginated, read-only | ✅ |
| `/users` — list, create, edit, roles, status, password reset | ✅ |
| Last-administrator and self-lockout guards | ✅ |
| Tests: 14 unit, 11 E2E | ✅ |
| Roles/permissions editing UI | ⬜ seeded and readable; not editable |
| Secure file uploads and private file authorization | ⬜ no files module yet |

**Verified:**

```
tsc --noEmit         ✅
eslint .             ✅
vitest run           ✅ 545 tests across 34 files
next build           ✅
playwright test      ✅ 129 tests (against the production build)
```

**Security decisions:**

- **Sign-ins are now audited.** `USER_SIGNED_IN` and `USER_SIGN_IN_FAILED` were
  declared in Phase 2 and never written — a system that records who changed a
  price but not who logged in has an incomplete answer to "who did this". The
  audited identity is the **email that was typed**, not a user id: a failure
  against an address with no account is exactly the event worth recording, and
  there is no user to attribute it to.
- **The failures double as the rate limiter's storage.** They are written
  anyway, they survive a deploy, and they are shared across instances — none of
  which is true of an in-memory counter.
- **The window is anchored on the oldest counted failure, not the newest.**
  Anchoring on the newest would let an attacker hold someone else's account shut
  indefinitely by failing once every few minutes.
- **Getting in clears the slate.** Failures are counted only since the last
  successful sign-in, so someone who mistyped twice and then succeeded does not
  carry those attempts around all day. The audit table is append-only, so this
  is a read, never a delete.
- **The throttle is checked before the password is compared**, so a locked-out
  identity costs an attacker a cheap indexed read rather than a bcrypt compare.
- **"Too many attempts" is the one thing worth distinguishing.** Everything else
  stays deliberately identical — "no such account" and "wrong password" produce
  the same words, and an E2E test asserts the two responses match exactly.
  Telling someone they are locked out reveals nothing an attacker did not
  already know, since they typed the address.
- **The audit screen has no write path at all.** An audit log that can be edited
  from the screen that displays it is not an audit log, and the page says so.
- **Accounts are deactivated, never deleted.** A deleted user takes the meaning
  of every audit row that names them; "Maria, now inactive" is a better answer
  than "someone who no longer exists".
- **The last administrator cannot be locked out**, checked against the state
  *after* the change and counting only active accounts — an inactive
  administrator cannot sign in to fix anything. Deactivating your own account is
  refused separately, because the last-administrator check would not catch it
  while another administrator exists.
- **Password minimum is length, not composition.** Twelve characters; rules
  about symbols mostly teach people to end passwords with `1!`.
- **A password reset is its own audit row**, not part of a general update —
  changing someone's password is a different decision from correcting their
  name, and burying it would hide it in the trail. What is recorded is *that*
  it changed, never what to.

**Security follow-ups deferred:**

- [ ] Editing roles and their permissions. They are seeded, enforced and
      readable; changing them still means a migration or the database.
- [ ] Per-IP throttling as well as per-identity, which needs the request IP
      threaded into `authorize` — Auth.js does not pass it today.
- [ ] Secure file uploads and private file authorization, which wait on the
      files module.
- [ ] Forced password change on first sign-in for an account an administrator
      created.
- [ ] Session revocation. JWT sessions cannot be invalidated server-side before
      they expire; deactivating an account stops the *next* sign-in, not the
      current session.

## Phase 14 — Marketplace integrations ✅ Complete (pipeline built, not connected)

**The half that belongs to this business is done; the connection is not.**
Connecting Shopee or TikTok Shop needs partner credentials this business has
never been given, so no channel is enabled and the endpoint refuses everything.
Every screen says so. Building a "live" adapter against a guessed payload shape
would have been a guess pretending to be an integration.

| Item | Status |
| --- | --- |
| `IntegrationAccount`, `ExternalOrder` + `IntegrationChannel` / `ExternalOrderStatus` | ✅ |
| Migration `20260816144420_marketplace_integrations` | ✅ |
| `src/lib/integrations/adapter.ts` — the normalised order and the adapter port | ✅ |
| `src/lib/integrations/signature.ts` — HMAC-SHA256, constant-time | ✅ |
| `src/lib/integrations/ingest.ts` — idempotent, transactional import | ✅ |
| `POST /api/integrations/[channel]/webhook` | ✅ |
| `/integrations` — connection settings, received orders, retry, ignore | ✅ |
| Manual import through the same path a webhook takes | ✅ |
| `integrations.view` / `integrations.manage` permissions | ✅ |
| Tests: 19 unit, 10 E2E | ✅ |
| Live Shopee and TikTok field mapping | ⬜ needs partner credentials |
| Marketplace settlement/payout reconciliation | ⬜ |

**Verified:**

```
tsc --noEmit         ✅
eslint .             ✅
vitest run           ✅ 564 tests across 35 files
next build           ✅
playwright test      ✅ 139 tests (against the production build)
```

**Integration decisions:**

- **Idempotency is a unique constraint, not a check.** `@@unique([channel,
  externalId])` plus an upsert means a marketplace that delivers the same
  webhook twice — which they all do — records once. There is an E2E test that
  imports the same order twice and asserts one order exists.
- **Prices come from the marketplace, and that is the deliberate exception.**
  Everywhere else a price is loaded from the catalogue and never taken from the
  caller. Here the money has already changed hands, and re-pricing the line from
  our own list would produce a figure that contradicts the payout report — which
  is the number the bank will agree with. The signature is what makes the
  payload trustworthy enough for that.
- **The marketplace's own total is checked, not trusted.** If the lines do not
  add up to it, the adapter has misread the payload and nothing is imported.
- **The payload is stored before it is imported**, and kept whether or not the
  import succeeds. Losing a marketplace order because this system disagreed with
  it once is not an option — the customer has already paid — so a failure is
  recorded with its reason and can be retried once the cause is fixed.
- **A disabled channel accepts nothing, even with a valid signature.** Turning a
  channel off has to actually stop it.
- **A channel cannot be enabled without a secret**, because the signature is the
  whole of the authentication on that endpoint.
- **The secret is never rendered back** — not masked, not present. A blank field
  keeps the stored one.
- **Marketplace buyers book against the shared walk-in customer**, with the
  buyer's masked name snapshotted onto the document. A marketplace gives the
  seller a display name and a masked phone; one customer record per marketplace
  buyer would fill the list with names nobody can match to a person.
- **Both adapters accept the normalised shape today.** That is exactly what a
  real adapter produces, so when credentials arrive only the field mapping is
  new and everything downstream is already proven.

**Bug found and fixed by these tests:** the auth proxy was intercepting the
webhook and redirecting it to `/login`. A 307 preserves the method, so a
marketplace's POST arrived at the login page and came back **405** — which reads
like a broken endpoint rather than a rejected request. Machine-to-machine
endpoints are now excluded from the session check; they authenticate with a
signature and refuse everything unverified themselves.

**Integration follow-ups deferred:**

- [ ] Live Shopee and TikTok Shop field mapping, once partner credentials exist.
      Each is a `normalise` function; nothing downstream changes.
- [ ] Payout/settlement reconciliation — marketplaces deduct fees before paying
      out, so the amount received will not equal the order total.
- [ ] Marketplace order cancellations and returns arriving as webhooks.
- [ ] Stock synchronisation back to the marketplace, which needs the bill of
      materials the POS stock steps are also waiting on.
- [ ] Replay protection on the webhook — a captured payload can currently be
      redelivered by anyone holding it, though idempotency limits the damage to
      nothing.

## Phase 15 — Production deployment ⬜ Not started

Hosting, managed PostgreSQL, private object storage, backups **with tested
restores**, monitoring.
