@AGENTS.md

# CLAUDE.md

# Printing Business Management System — Claude Code Instructions

## Project

Build a production-ready Printing Business Management System for a Philippine printing business.

Stack:

- Next.js App Router
- React
- TypeScript strict mode
- PostgreSQL
- Prisma ORM
- Tailwind CSS
- shadcn/ui
- Lucide
- React Hook Form
- Zod
- TanStack Table where useful
- Recharts for dashboard charts
- Auth.js/NextAuth-compatible authentication
- Vitest/Jest
- Playwright

Read `PROJECT_SPEC.md` before implementing substantial features.

## Core Modules

The application must support:

1. Dashboard
2. POS
3. Customers
4. Products and services
5. Printing pricing engine
6. Materials
7. Inventory
8. Suppliers
9. Purchasing
10. Orders
11. Production workflow
12. Invoices
13. Payments
14. Refunds
15. Expenses
16. Financial reports
17. Quarterly BIR-ready reports
18. Annual BIR-ready reports
19. Files/design attachments
20. Users
21. Roles and permissions
22. Audit logs
23. Future Shopee integration
24. Future TikTok Shop integration

## Non-Negotiable Rules

### Inspect first

Before changing code:

1. Inspect the repository.
2. Read `package.json`.
3. Inspect the Next.js version.
4. Inspect Prisma configuration/schema.
5. Inspect authentication.
6. Inspect existing routes/components.
7. Inspect tests.
8. Reuse existing conventions when appropriate.

Never blindly overwrite existing working functionality.

### Business logic

Business-critical logic belongs on the server.

Never trust the browser for:

- totals
- discounts
- tax
- stock
- permissions
- payment status
- invoice totals
- customer IDs
- product prices

Recalculate authoritative values on the server.

### Database

PostgreSQL is the production source of truth.

Use Prisma migrations.

Use:

- foreign keys
- unique constraints
- indexes
- transactions
- Decimal for money
- DateTime for timestamps
- enums for stable statuses
- JSONB/Json only where appropriate

Never use SQLite for production.

### Money

Use Prisma Decimal or an equivalent Decimal-safe implementation.

Currency is PHP / Philippine Peso.

Never use JavaScript floating-point arithmetic as the authoritative financial calculation.

### Inventory

Inventory is a ledger, not a manually edited number.

Supported movement concepts:

```text
INITIAL_STOCK
PURCHASE
SALE
PRODUCTION_USAGE
ADJUSTMENT
RETURN
DAMAGE
WASTAGE
TRANSFER_IN
TRANSFER_OUT
REVERSAL
```

Inventory-changing operations must use database transactions.

Never silently overwrite inventory history.

### POS

POS transaction flow:

```text
Validate cart
→ Load authoritative products/prices
→ Calculate totals on server
→ Validate stock
→ Create order
→ Create order items
→ Create invoice
→ Create payment
→ Create inventory movements
→ Create audit events
→ Commit
```

If a required step fails, roll back the transaction.

### Pricing

Support:

```text
FIXED
QUANTITY
AREA_SQFT
AREA_SQM
LENGTH
PAGES
HOURS
CUSTOM
```

Example:

```text
3 ft × 4 ft × ₱150/sq.ft.
= ₱1,800
```

The pricing engine must be reusable and server-side.

### Orders

Suggested statuses:

```text
QUOTE
PENDING_PAYMENT
DEPOSIT_PAID
PAID
FOR_DESIGN
DESIGN_APPROVED
FOR_PRINTING
PRINTING
QUALITY_CHECK
READY_FOR_PICKUP
COMPLETED
ON_HOLD
CANCELLED
REFUNDED
```

Record status history.

### Payments

Support:

- Cash
- GCash
- Maya
- Bank Transfer
- Card
- Shopee
- TikTok Shop
- Other

Support partial payments, multiple payments and refunds.

### Invoices

Finalized financial records must not be silently deleted or rewritten.

Use:

- void
- cancellation
- refund
- reversal
- adjustment

with audit records.

Document numbers must be generated server-side and concurrency-safe.

### Tax / BIR

The application produces BIR-ready records/reports. Do not claim automatic BIR filing unless an official, verified integration is implemented.

Do not hard-code a tax regime without confirming the business configuration.

Do not assume VAT status, tax rate, filing form, or invoice regime.

Tax settings must be configurable and historically reproducible.

When implementing a specific BIR form or current requirement, verify authoritative BIR requirements first.

### Security

Implement:

- authentication
- server-side authorization
- validation
- secure sessions
- password hashing
- rate limiting where appropriate
- secure file uploads
- private file authorization
- audit logging
- environment-based secrets

Never commit secrets.

### Roles

Initial roles:

```text
ADMIN
MANAGER
CASHIER
DESIGNER
PRODUCTION
INVENTORY
ACCOUNTANT
```

Authorization must be enforced on the server, not only in the UI.

### Audit

Audit:

- inventory adjustments
- invoice voids
- cancellations
- refunds
- price changes
- tax changes
- business setting changes
- user/role/permission changes
- expense changes
- order status changes
- important integration events

Do not log passwords, API keys, tokens or other secrets.

## Architecture

Prefer a modular monolith.

Recommended structure:

```text
src/
├── app/
│   ├── (auth)/
│   ├── (dashboard)/
│   │   ├── dashboard/
│   │   ├── pos/
│   │   ├── orders/
│   │   ├── customers/
│   │   ├── products/
│   │   ├── inventory/
│   │   ├── purchasing/
│   │   ├── invoices/
│   │   ├── payments/
│   │   ├── expenses/
│   │   ├── reports/
│   │   ├── bir/
│   │   ├── files/
│   │   ├── users/
│   │   └── settings/
│   └── api/
├── actions/
├── components/
├── lib/
│   ├── db/
│   ├── auth/
│   ├── permissions/
│   ├── pricing/
│   ├── inventory/
│   ├── orders/
│   ├── payments/
│   ├── invoices/
│   ├── tax/
│   ├── reports/
│   ├── files/
│   └── integrations/
├── validations/
├── types/
└── config/

prisma/
├── schema.prisma
├── migrations/
└── seed.ts
```

Use React Server Components by default.

Use client components only when interactivity/browser APIs require them.

Use Server Actions for internal mutations when appropriate.

Use Route Handlers for webhooks, external APIs, marketplace integrations and machine-to-machine communication.

## Testing

Critical tests:

### Pricing

- fixed pricing
- quantity
- dimensions
- discounts
- tax

### Inventory

- purchase
- sale
- adjustment
- insufficient stock
- reversal

### POS

- authoritative server totals
- payment
- partial payment
- invoice
- rollback

### Orders

- valid transitions
- invalid transitions
- cancellation

### Reports

- daily
- monthly
- quarterly
- annual

### Authorization

- allowed actions
- denied actions

### E2E

```text
Login
→ POS
→ Customer
→ Product
→ Dimensions
→ Payment
→ Invoice
→ Inventory
```

## UI

Use Tailwind + shadcn/ui consistently.

Design should be:

- professional
- clean
- accessible
- responsive
- desktop-first
- fast

POS should minimize clicks and support keyboard-friendly workflows.

Lists should provide:

- search
- filtering
- sorting
- pagination
- loading states
- empty states
- error states

Destructive actions require confirmation.

## Development Process

For every feature:

1. Plan.
2. Inspect current implementation.
3. Update database if required.
4. Implement business logic.
5. Add Zod validation.
6. Add authorization.
7. Implement UI.
8. Add tests.
9. Run typecheck.
10. Run lint.
11. Run relevant tests.
12. Fix regressions.
13. Update documentation.

Do not claim a feature is complete without verification.

## Definition of Done

A feature is complete only when:

- schema is correct
- migration works
- validation exists
- authorization exists
- server logic works
- UI works
- errors are handled
- tests exist
- typecheck passes
- lint passes
- relevant tests pass
- documentation is updated where needed

## Implementation Order

1. Foundation
2. Authentication and authorization
3. Business settings
4. Customers
5. Products/services/pricing
6. Materials/inventory
7. Suppliers/purchasing
8. Orders/production
9. POS
10. Finance
11. Reports
12. BIR-ready reporting
13. Audit/security hardening
14. Marketplace integrations
15. Production deployment

## Final Principle

This is a real business system, not a demo.

Prioritize:

```text
Data Integrity
↓
Financial Accuracy
↓
Inventory Accuracy
↓
Security
↓
Auditability
↓
Usability
↓
Reporting
↓
Integrations
```

