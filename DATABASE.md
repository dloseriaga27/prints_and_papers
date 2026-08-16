# Database

Documents the schema **as actually implemented**, not as planned. The full
target entity list lives in [PROJECT_SPEC.md §40](PROJECT_SPEC.md); this file
only describes what exists in `prisma/schema.prisma` today.

Last updated: 2026-08-16 (Phase 7)

## Current state

### Migrations

| Migration | Contents |
| --- | --- |
| `20260812235441_init_auth` | Users, roles, permissions, join tables, audit log |
| `20260813141156_business_configuration` | Business profile, tax configuration, rates, periods, document sequences, settings — plus hand-written CHECK constraints |
| `20260814052743_customers` | Customers, with a CHECK that every row has a usable name |
| `20260814055626_catalog` | Categories, products, effective-dated product prices, and the `PricingType` / `TaxCategory` / `LengthUnit` enums |
| `20260815131004_materials_inventory` | Materials and the append-only stock ledger, plus the `MaterialUnit` / `InventoryMovementType` enums and 8 CHECK constraints |
| `20260816020904_suppliers_purchasing` | Suppliers, purchase orders and their items, the `PurchaseOrderStatus` enum, `SUPPLIER` added to `DocumentType`, and 11 CHECK constraints |
| `20260816071018_acknowledgement_receipt` | `SalesDocumentType` enum and `tax_configurations.sales_document`, plus `ACKNOWLEDGEMENT_RECEIPT` on `DocumentType` |
| `20260816074219_orders_production` | Orders, order items and status history, the `OrderSource` / `OrderStatus` / `OrderPriority` / `DiscountType` enums, and 11 CHECK constraints |
| `20260816082844_pos_payments` | Sales documents and payments, the `PaymentMethod` / `PaymentStatus` enums, and 5 CHECK constraints |
| `20260816095429_walk_in_buyer_details` | Optional buyer name, contact number and address on a sales document |
| `20260816101012_finance_refunds_expenses` | Refunds and expenses, the `ExpenseCategory` enum, `REFUND` / `EXPENSE` document types, and 4 CHECK constraints |
| `20260816144420_marketplace_integrations` | Integration accounts and external orders, the `IntegrationChannel` / `ExternalOrderStatus` enums |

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
| `customers` | `Customer` | Customers. Archived, never deleted — orders and invoices reference them. |
| `categories` | `Category` | Catalogue grouping. Configurable; eight are seeded. |
| `products` | `Product` | Sellable products and services. **No price column** — see below. |
| `product_prices` | `ProductPrice` | Effective-dated catalogue prices, with cost. |
| `materials` | `Material` | Consumables the shop buys and uses up. **No stock column** — see below. |
| `inventory_movements` | `InventoryMovement` | The stock ledger. Append-only; one signed row per movement. |
| `suppliers` | `Supplier` | Businesses the shop buys materials from. |
| `purchase_orders` | `PurchaseOrder` | An order placed with a supplier. Money columns are **derived**. |
| `purchase_order_items` | `PurchaseOrderItem` | One material per line, with what has been received so far. |
| `orders` | `Order` | Customer work. Money columns are **derived**; there is no paid/balance column. |
| `order_items` | `OrderItem` | One priced line, storing what was true when the order was placed. |
| `order_status_history` | `OrderStatusHistory` | Append-only record of every status change, including creation. |
| `sales_documents` | `SalesDocument` | The document handed to the customer. **Not** called `invoices` — see below. |
| `payments` | `Payment` | Money received against an order. Voided, never deleted. |
| `refunds` | `Refund` | Money given back. Its own record — never an edit to the payment it answers to. |
| `expenses` | `Expense` | Money the business spends. Edited, never deleted. |
| `integration_accounts` | `IntegrationAccount` | One row per marketplace. Holds the webhook secret. |
| `external_orders` | `ExternalOrder` | An order as the marketplace sent it, kept verbatim. |

Notes:

- `audit_logs.user_id` is nullable with `onDelete: SetNull`, so deleting a user
  never destroys the audit trail.
- **`DATE` columns are UTC midnights through Prisma — but not through raw
  `pg`.** Prisma reads `2023-07-01` back as `2023-07-01T00:00:00.000Z`, which is
  what the tax code expects. Plain node-postgres parses the same column into a
  *local* midnight, which on a UTC+8 machine is `2023-06-30T16:00:00Z` — a rate
  boundary a day early. If you query these tables with raw SQL, convert
  explicitly; do not compare the Date objects.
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
- **Customer codes use that same allocator** via `DocumentType.CUSTOMER`. It is
  not a document, but it needs identical collision-free behaviour, and a second
  numbering mechanism would be one more thing to get wrong.
- **`customers` has no delete path.** A CHECK requires at least one of
  `first_name`, `last_name` or `company_name` to be non-blank, so no row can be
  unnameable on an invoice.
- **`products` deliberately has no price column.** The price is whichever
  `product_prices` row is in force on the date being asked about — the row with
  `effective_to IS NULL` for "now". A denormalised copy would be a second source
  of truth for money, and the two would eventually disagree. Changing a price
  closes the current row and inserts a new one; nothing is ever updated in place.
- **`materials` deliberately has no stock column**, for the same reason
  `products` has no price column. Stock on hand is
  `SUM(inventory_movements.quantity)` for that material; a cached balance would
  be a second source of truth for a physical count.
- **`inventory_movements.quantity` is signed**: positive moves stock in,
  negative moves it out. The sign is derived from `type` by `signedQuantity`
  and never supplied by a caller, and the database enforces it — a CHECK
  requires `PURCHASE`, `RETURN`, `TRANSFER_IN` and `INITIAL_STOCK` to be
  positive, and `SALE`, `PRODUCTION_USAGE`, `DAMAGE`, `WASTAGE` and
  `TRANSFER_OUT` to be negative. `ADJUSTMENT` and `REVERSAL` may be either, but
  never zero.
- **Stock writes lock the material row.** Every movement runs inside a
  transaction that first takes `SELECT id FROM materials … FOR UPDATE`, because
  reading the balance and then inserting is a read-modify-write. Without the
  lock two concurrent withdrawals both see the old balance and stock goes
  negative.
- **Movements are never updated or deleted.** A correction is a `REVERSAL` row
  mirroring the original; `reversal_of_id` is `UNIQUE`, so nothing can be
  reversed twice, and the FK is `onDelete: Restrict` on both sides — a material
  with ledger history cannot be deleted out from under it.
- **A CHECK requires a reason** on `ADJUSTMENT`, `DAMAGE` and `WASTAGE` rows.
  The same rule exists in the pure ledger module and in the Zod schema; at the
  database level it also holds for writes that bypass the service.
- **`inventory_movements.unit_cost` records the cost at the time of the
  movement**, so consumption can be valued against what the stock actually cost
  rather than today's price on `materials.cost_per_unit`.
- **A purchase order's money columns are derived from its lines.** `subtotal`,
  `tax_total` and `total` are recomputed by `calculateOrderTotals` on every
  write and are never accepted from a request; a CHECK requires
  `total = subtotal + tax_total`, so a row whose printed total does not match
  its parts cannot exist. `tax_total` is zero — a non-VAT buyer cannot claim
  input VAT, so it is part of the unit cost.
- **`purchase_order_items.received_quantity` is capped by a CHECK.** Over-receipt
  is the failure mode that quietly inflates stock: more is booked in than was
  ordered, the ledger stops agreeing with the delivery notes, and nobody
  notices. The same rule exists in the pure receipt planner and in the service;
  the constraint catches anything that bypasses both.
- **Receiving is the only path from a purchase order into stock.** It writes
  `inventory_movements` rows with `reference_type = 'PurchaseOrder'` and the
  order's id, inside the same transaction that updates the lines and the order
  status. There is no column anywhere that a receipt increments directly.
- **Suppliers and purchase orders cannot be deleted out from under their
  history**: `purchase_orders.supplier_id` and `purchase_order_items.material_id`
  are `onDelete: Restrict`. Items cascade from their order, which is safe
  because an order with receipts against it cannot be deleted anyway — its
  movements reference it.
- **Supplier codes use the same allocator as customer codes and invoice
  numbers**, via `DocumentType.SUPPLIER`. A second numbering mechanism would be
  one more thing to get wrong.
- **`order_items` is a snapshot, not a join.** Price, measurements, billable
  units, tax category and rate, and the pricing engine's derivation are all
  stored on the row. `product_id` is nullable with `onDelete: SetNull`, so
  deleting a product can never change what a past order says it charged.
- **`orders` has no `amount_paid` or `balance` column**, for the same reason
  `materials` has no stock column and `products` has no price column: what has
  been paid is the sum of the payments against the order. A cached copy would be
  a second source of truth for money.
- **Order money is checked at the table.** `total = subtotal - discount_total +
  tax_total` on the order; on each line `net_amount = subtotal -
  discount_amount`, the discount cannot exceed the line, and the total is the
  net plus whatever tax was added on top — with the inclusive and exclusive
  cases spelled out separately, because they differ.
- **A non-taxable line cannot carry tax.** Under the shop's non-VAT
  registration every line is `NON_TAXABLE`, so this is the constraint that would
  catch a percentage-tax amount leaking onto a customer's line — the thing
  `resolveLineTax` exists to prevent.
- **`order_status_history` is append-only and includes the order's creation**,
  so the trail starts where the order does. `from_status` is what makes a hold
  reversible: resuming reads the status the order was held from rather than
  guessing one. A CHECK stops a row claiming a change from a status to itself.
- **Customers cannot be deleted out from under their orders**
  (`orders.customer_id` is `onDelete: Restrict`); items and history cascade from
  their order, which is correct because they have no meaning without it.
- **The table is `sales_documents`, not `invoices`.** The business currently
  issues an Acknowledgement Receipt, which is a supplementary document and
  explicitly not a BIR sales invoice; a table called `invoices` full of things
  that are not invoices would be exactly the mislabelling the rest of this
  schema avoids. `document_type` records which was issued, and the number comes
  from that type's own `document_sequences` row.
- **A sales document has no items.** The order's items are already a snapshot of
  what was charged; a second copy would be a second source of truth. The
  document snapshots the money and the regulatory facts — including the notice
  it had to carry, copied rather than referenced, so a reprint matches the paper
  the customer was handed.
- **Documents and payments are voided, never deleted.** Both carry
  `voided_at`/`voided_reason` with a CHECK that a void has both, and
  `payments.status` cannot be `VOIDED` without them. The document keeps its
  number: a gap in an authorised series is what an examiner asks about, a void
  with a reason is what they expect to see.
- **`payments.amount` must be positive.** A negative payment would be a refund
  wearing a disguise, and a refund is its own record with its own controls
  (PROJECT_SPEC.md §22 — "Never edit an original payment merely to hide a
  refund").
- **`sales_documents.buyer_name` / `buyer_phone` / `buyer_address` name the
  buyer when the customer record does not.** A counter sale is booked against
  the shared walk-in customer so the customer list stays usable, but the person
  at the counter may still give a name — and a document that identifies its
  buyer is worth more than one that says "Walk-in customer". Snapshotted like
  the rest of this table, so a reprint matches the paper.
- **`sales_documents.order_id` is unique** — one document per order today.
  Partial or consolidated invoicing would relax it, and would need document
  items to go with it.
- **`refunds` is a separate table, not a negative payment.** A refund has its
  own authorisation, its own `RF-` number and a non-nullable `reason` (with a
  CHECK that it is not blank), because a refund with no stated reason is
  indistinguishable from money going missing. `payments.amount > 0` and
  `refunds.amount > 0` are both enforced, so neither can masquerade as the
  other. Every FK here is `Restrict`: nothing that money hangs off can be
  deleted.
- **What an order owes is computed, never stored.** Paid is the sum of completed
  payments, less refunds; a refund puts what it gave back on the customer's side
  of the ledger again. There is no balance column anywhere.
- **`expenses` has no delete path.** An expense that was recorded and then
  vanished is a hole in the books, so corrections are updates and the audit log
  keeps the before and after. CHECKs require a positive amount and a non-blank
  payee — an expense paid to nobody cannot be substantiated.
- **`ExpenseCategory` is a database enum**, not free text, because expenses are
  reported on by category and a typo would silently split a year's electricity
  into two lines.
- **`external_orders` is unique on `(channel, external_id)`** — this constraint
  *is* the idempotency guarantee (PROJECT_SPEC.md §58 — "External order IDs must
  be unique per integration"). Every marketplace redelivers webhooks; the
  database, not the application, is what makes a redelivery produce one order.
- **The payload is stored verbatim**, whether or not the import succeeded, so a
  disagreement with a payout report can be settled against what actually arrived
  rather than against what this system made of it. A failed import keeps its
  reason and can be retried.
- **`integration_accounts.webhook_secret` is never selected into anything that
  reaches a browser** — the settings screen is told only whether a secret
  exists. `external_orders.order_id` is unique, so one marketplace order can
  never map to two internal ones.
- **`tax_configurations.sales_document` records what customers are actually
  given**, effective-dated like everything else in that table. A Sales Invoice is
  the BIR primary sales document; an Acknowledgement Receipt is a *supplementary*
  document (RR 7-2024) and is not valid for a buyer's claim of input tax. The two
  draw from **separate `document_sequences` rows** — sharing the series would
  burn authorised invoice serials on documents that are not invoices, leaving
  gaps in the invoice range that an examiner would ask about.
- The migration **backfilled** existing configuration rows to
  `ACKNOWLEDGEMENT_RECEIPT` rather than superseding them, because no sales
  document had ever been issued by this system and there was no history to
  preserve. Every change from here goes through `changeSalesDocument`, which
  closes the current configuration and opens a new one.
- **`PricingType`, `TaxCategory` and `LengthUnit` are database enums**, and the
  pricing engine's TypeScript constants are declared `satisfies` the generated
  types. The schema is the single source of truth for that vocabulary; a value
  present in only one place fails to compile, and a test catches omissions.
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

It also seeds the business configuration and eight default catalogue categories from
[src/config/business-defaults.ts](src/config/business-defaults.ts): a non-VAT
percentage-tax configuration, both historical percentage tax rates (1% for the
CREATE period, 3% from 1 July 2023), the 2026 quarterly and annual periods with
their statutory 2551Q deadlines, and eleven document sequences. It also seeds 12
starter materials — the material rows only, with **no opening stock**: a balance
nobody counted would be unattributable in the ledger.

No suppliers are seeded. Unlike a material, a supplier is a real named business,
and inventing one would put a fictional vendor into the shop's own purchase
records. No orders are seeded either — an order is a transaction, and fake ones
would be fictional sales in the books.

One customer *is* seeded: a shared **walk-in customer**, created once and never
overwritten. Every sale needs a customer for its document, and a throwaway
customer row per counter sale would fill the customer list with noise. Its code
comes from the same allocator every other customer uses.

Two things it deliberately does **not** overwrite:

- **An existing business profile.** It is created only when none exists: the
  name, TIN and address print on every invoice, so a correction made through
  Settings outranks this repo.
- **`next_number`.** Re-seeding updates a sequence's prefix and padding only —
  rewinding would re-issue an invoice number already given to a customer. The
  same applies to category names, which are keyed on slug.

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
