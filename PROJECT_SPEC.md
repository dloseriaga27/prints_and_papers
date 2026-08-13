# PROJECT_SPEC.md

# Printing Business Management System

## 1. Product Overview

Create a full-stack web application for a Philippine printing business.

The system will become the central source of truth for:

- POS
- Customers
- Products
- Printing services
- Custom pricing
- Materials
- Inventory
- Suppliers
- Purchasing
- Orders
- Production
- Payments
- Invoices
- Refunds
- Expenses
- Financial reporting
- Quarterly tax/BIR-ready reporting
- Annual tax/BIR-ready reporting
- Files/designs
- Users
- Permissions
- Audit logs
- Future Shopee integration
- Future TikTok Shop integration

Technology:

```text
Next.js App Router
React
TypeScript
PostgreSQL
Prisma
Tailwind CSS
shadcn/ui
Lucide
Zod
React Hook Form
TanStack Table
Recharts
Auth.js / NextAuth-compatible authentication
Vitest/Jest
Playwright
```

---

# 2. Main Navigation

```text
Dashboard

SALES
├── POS
├── Orders
├── Quotes
├── Invoices
├── Payments
└── Refunds

CUSTOMERS
├── Customers
└── Customer Groups

CATALOG
├── Products
├── Services
├── Categories
└── Pricing

INVENTORY
├── Materials
├── Stock Overview
├── Stock Movements
├── Low Stock
├── Adjustments
└── Inventory Valuation

PURCHASING
├── Suppliers
├── Purchase Orders
├── Receiving
└── Supplier Payments

FINANCE
├── Income
├── Expenses
├── Accounts Receivable
├── Accounts Payable
└── Cash Flow

REPORTS
├── Sales
├── Inventory
├── Customers
├── Financial
└── Tax / BIR

FILES
├── Customer Files
└── Order Files

USERS
├── Users
├── Roles
└── Permissions

SETTINGS
├── Business
├── Tax
├── POS
├── Invoice
├── Inventory
└── System

AUDIT LOG
```

---

# 3. Dashboard

## KPI Cards

Display:

- Today's sales
- Today's transactions
- Today's orders
- Monthly sales
- Monthly expenses
- Estimated monthly profit
- Pending orders
- Ready-for-pickup orders
- Outstanding customer balances
- Low-stock materials
- Inventory value
- Cash sales
- Digital payment sales

## Charts

- Sales by day
- Sales by month
- Sales by category
- Sales by product
- Payment method breakdown
- Order status breakdown
- Expenses by category

## Recent Activity

Display:

- recent orders
- recent payments
- inventory alerts
- expenses
- important audit activity

---

# 4. Business Profile

Fields:

```text
Business Name
Trade Name
TIN
RDO
Business Address
Phone
Email
Logo
Registration Information
Tax Registration Type
VAT Status
Accounting Period
```

Only authorized administrators may modify tax/business settings.

Important setting changes must be audited.

---

# 5. Customers

## Customer Types

```text
INDIVIDUAL
BUSINESS
GOVERNMENT
WALK_IN
ONLINE
MARKETPLACE
```

## Customer Fields

```text
id
customer_code
customer_type
first_name
last_name
company_name
contact_person
email
phone
address
city
province
postal_code
tin
notes
status
created_at
updated_at
```

## Features

- Create
- Edit
- Search
- Filter
- Archive/deactivate
- Customer profile
- Order history
- Quotes
- Invoices
- Payments
- Outstanding balance
- Files
- Notes

## Customer Summary

```text
Total Orders
Total Sales
Total Paid
Outstanding Balance
Last Order
Last Payment
```

---

# 6. Product Catalog

Products can be:

```text
PHYSICAL_PRODUCT
PRINTING_SERVICE
CUSTOM_PRODUCT
SERVICE
```

Examples:

```text
Tarpaulin Printing
Sticker Printing
Business Cards
Invitations
Lanyards
T-Shirts
Mugs
ID Cards
Photocopy
Document Printing
Lamination
Binding
```

## Product Fields

```text
id
sku
name
description
category_id
product_type
pricing_type
base_price
cost
tax_category_id
track_inventory
active
created_at
updated_at
```

Product prices must support historical transaction snapshots.

Changing a current catalog price must not modify existing orders or invoices.

---

# 7. Categories

Default examples:

```text
Large Format Printing
Digital Printing
Apparel
Promotional Products
Stationery
Photo Services
Finishing
Other
```

Categories must be configurable.

---

# 8. Pricing Engine

The system must support:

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

## Fixed

```text
1 item × ₱100
= ₱100
```

## Quantity

```text
100 cards × ₱5
= ₱500
```

## Area

```text
3 ft × 4 ft
= 12 sq.ft.

12 × ₱150
= ₱1,800
```

## Pages

```text
50 pages × ₱3
= ₱150
```

The pricing engine must:

- use Decimal-safe calculations
- validate dimensions
- validate quantity
- support discounts
- support tax
- return calculation details
- be reusable
- work in POS
- work in orders
- calculate authoritatively on the server

The client may preview calculations, but the server must recalculate.

---

# 9. Materials

Materials are consumable inventory.

Examples:

```text
Tarpaulin
Vinyl
Sticker Paper
Bond Paper
Photo Paper
Cardstock
Ink
Toner
Lamination Film
HTV
Blank T-Shirts
Blank Mugs
ID Cards
Lanyard Material
Packaging
```

## Fields

```text
id
sku
name
description
category
unit
cost_per_unit
reorder_level
active
created_at
updated_at
```

Supported units may include:

```text
piece
sheet
roll
meter
square_meter
square_foot
liter
kilogram
box
```

---

# 10. Inventory

Inventory must be based on a transaction ledger.

## Movement Types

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

## Inventory Transaction

Conceptually:

```text
id
material_id
transaction_type
quantity
unit_cost
reference_type
reference_id
reason
created_by
created_at
```

Use one consistent convention for quantity direction.

Never silently overwrite historical inventory.

---

# 11. Inventory Rules

## Purchase

```text
Purchase received
→ Inventory increases
→ Movement recorded
```

## Production Usage

```text
Order/production action
→ Material usage calculated
→ Inventory decreases
→ Movement recorded
```

## Adjustment

```text
Authorized user
→ Quantity entered
→ Reason required
→ Inventory movement created
→ Audit event created
```

## Wastage/Damage

A reason is required.

Inventory mutations must be atomic.

---

# 12. Product Material Recipes / BOM

Support product-to-material relationships.

Example:

```text
3 × 4 ft Tarpaulin
→ 12 sq.ft. Tarpaulin
```

Example:

```text
100 Business Cards
→ Cardstock consumption
→ Configured consumables
```

Recipe structure:

```text
product_id
material_id
quantity_per_unit
unit
wastage_factor
```

Do not hard-code material usage inside POS UI components.

---

# 13. Suppliers

Fields:

```text
id
supplier_code
company_name
contact_person
email
phone
address
tin
notes
active
```

Features:

- CRUD
- search
- purchase history
- supplier balance
- payments

---

# 14. Purchasing

## Purchase Order

Fields:

```text
Purchase Order Number
Supplier
Order Date
Expected Date
Status
Subtotal
Tax
Total
Notes
```

Statuses:

```text
DRAFT
ORDERED
PARTIALLY_RECEIVED
RECEIVED
CANCELLED
```

## Purchase Order Item

```text
Material
Quantity
Unit Cost
Subtotal
Tax
Total
```

Receiving must create inventory transactions.

---

# 15. Orders

An order represents customer work.

## Sources

```text
POS
WALK_IN
WEBSITE
SHOPEE
TIKTOK_SHOP
MANUAL
```

## Fields

```text
id
order_number
customer_id
source
status
subtotal
discount
tax
total
amount_paid
balance
notes
created_by
created_at
updated_at
```

---

# 16. Order Items

Fields:

```text
id
order_id
product_id
description
quantity
width
height
unit
pricing_type
unit_price
subtotal
discount
tax
total
notes
```

Store historical values on transaction records.

---

# 17. Production Workflow

Recommended flow:

```text
QUOTE
↓
PENDING_PAYMENT
↓
DEPOSIT_PAID
↓
FOR_DESIGN
↓
DESIGN_APPROVED
↓
FOR_PRINTING
↓
PRINTING
↓
QUALITY_CHECK
↓
READY_FOR_PICKUP
↓
COMPLETED
```

Also support:

```text
PAID
ON_HOLD
CANCELLED
REFUNDED
```

Every important status change should be recorded.

---

# 18. Production Board

Provide a Kanban/table view:

```text
For Design
Design Approved
For Printing
Printing
Quality Check
Ready for Pickup
Completed
```

Order cards should show:

- order number
- customer
- product
- quantity
- due date
- assigned staff
- priority
- status

---

# 19. POS

POS requirements:

- Customer selection
- Walk-in customer
- Product search
- SKU search
- Custom item
- Dimensions
- Quantity
- Pricing
- Discounts
- Tax
- Notes
- Deposit
- Full payment
- Multiple payments
- Invoice
- Receipt

## POS Layout

```text
┌─────────────────────────────────────────────┐
│ Customer / Search / Order                  │
├───────────────────────┬─────────────────────┤
│ Product Search        │ Cart                │
│ Product List          │ Item Details        │
│                       │ Quantity            │
│                       │ Dimensions          │
│                       │ Price               │
│                       │ Subtotal            │
│                       │ Discount            │
│                       │ Tax                 │
│                       │ TOTAL               │
│                       │ Payment             │
└───────────────────────┴─────────────────────┘
```

POS totals must be recalculated on the server.

---

# 20. Payment Methods

```text
CASH
GCASH
MAYA
BANK_TRANSFER
CARD
SHOPEE
TIKTOK_SHOP
OTHER
```

## Payment Fields

```text
id
order_id
invoice_id
payment_method_id
amount
reference_number
status
paid_at
received_by
notes
```

Support:

- full payment
- partial payment
- multiple payments
- refunds

---

# 21. Invoices

Invoice numbers must be generated server-side.

Example:

```text
INV-2026-000001
INV-2026-000002
```

Preserve:

- customer
- invoice date
- items
- historical prices
- discounts
- tax
- total
- payments
- balance

Finalized invoices must not be silently deleted.

---

# 22. Refunds

Refunds are separate financial records.

Fields:

```text
id
invoice_id
payment_id
amount
reason
refund_method
reference_number
processed_by
processed_at
```

Inventory returns should create inventory movements.

Never edit an original payment merely to hide a refund.

---

# 23. Quotes

Statuses:

```text
DRAFT
SENT
ACCEPTED
REJECTED
EXPIRED
CONVERTED
```

Support:

- customer
- items
- dimensions
- pricing
- discounts
- tax
- total
- validity
- notes
- files

Quotes can convert to orders.

---

# 24. Expenses

Categories:

```text
RENT
ELECTRICITY
INTERNET
SALARIES
MATERIALS
INK
EQUIPMENT
MAINTENANCE
TRANSPORTATION
DELIVERY
ADVERTISING
SOFTWARE
BANK_FEES
MARKETPLACE_FEES
OTHER
```

Fields:

```text
id
expense_number
category_id
date
payee
amount
payment_method
reference_number
description
attachment
created_by
created_at
updated_at
```

---

# 25. Accounts Receivable

Track:

```text
Customer
Invoice
Invoice Date
Due Date
Total
Paid
Balance
Status
```

Aging:

```text
Current
1-30 days
31-60 days
61-90 days
90+ days
```

---

# 26. Accounts Payable

Track:

```text
Supplier
Purchase Order
Reference
Date
Due Date
Total
Paid
Balance
```

---

# 27. Financial Reports

## Sales Report

Filters:

- date
- customer
- product
- category
- payment method
- source

Display:

```text
Gross Sales
Discounts
Tax
Net Sales
Payments
Outstanding
```

## Expense Report

Display:

```text
Total
By Category
By Date
By Payment Method
```

## Estimated Profit

```text
Sales
- Discounts
- Known Material/COGS
- Expenses
= Estimated Profit
```

Clearly label management estimates versus formal accounting figures.

---

# 28. Inventory Reports

Provide:

- current stock
- low stock
- out of stock
- movements
- purchases
- material usage
- wastage
- damage
- returns
- inventory valuation

Every result should be traceable to inventory transactions.

---

# 29. Customer Reports

Provide:

- top customers
- sales by customer
- repeat customers
- outstanding balances
- order count
- lifetime sales

---

# 30. BIR / Philippine Tax Reporting

## Objective

Maintain structured transaction records and reports that support the business's Philippine tax/accounting workflow.

This system is not automatically a government filing system.

Do not claim automatic BIR filing without a verified official integration.

## Tax Configuration

Store:

```text
Tax Registration Type
VAT Status
Tax Rates
Tax Categories
Effective Dates
Tax Periods
TIN
RDO
Invoice Settings
```

## Tax Categories

Potential categories:

```text
TAXABLE
VAT_EXEMPT
ZERO_RATED
NON_TAXABLE
```

Actual categories must match the business's tax configuration and applicable requirements.

---

# 31. Tax Periods

Support:

```text
MONTHLY
QUARTERLY
ANNUAL
```

Example:

```text
2026 Q1
January 1 → March 31
```

Statuses:

```text
OPEN
UNDER_REVIEW
LOCKED
```

Locked periods require authorized adjustment/reversal procedures.

---

# 32. Quarterly BIR-Ready Reports

Support Q1-Q4.

Reports should include, as applicable:

- gross sales
- discounts
- taxable sales
- exempt sales
- zero-rated sales
- tax amounts
- purchases
- expenses
- refunds
- voids
- adjustments
- transaction counts
- source references

Do not invent official BIR forms.

When a specific BIR form or current filing requirement is implemented, verify the current official requirements before coding.

---

# 33. Annual Reports

Provide:

- annual sales
- annual purchases
- annual expenses
- annual tax summary
- invoice summary
- payment summary
- customer summary
- supplier summary
- monthly breakdown
- quarterly breakdown

---

# 34. Tax Traceability

Every tax report total must be traceable.

Example:

```text
Annual Sales
↓
Quarter
↓
Invoice
↓
Invoice Item
↓
Payment / Adjustment
```

Authorized users should be able to drill down from report totals to source transactions.

---

# 35. Report Exports

Support:

```text
CSV
XLSX
PDF
Print
```

Exports should include:

- business name
- TIN where configured
- report title
- period
- generated date
- generated by
- totals
- detail rows where applicable

---

# 36. Files

Attach files to:

```text
Customer
Order
Quote
Invoice
Expense
Purchase Order
```

Metadata:

```text
id
original_name
storage_path
mime_type
size
customer_id
order_id
uploaded_by
created_at
```

Use private storage and authorization.

Potential files:

- design
- artwork
- proof
- final file
- invoice
- receipt
- supplier document

---

# 37. Users and Roles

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

## Permissions

Initial permission examples:

```text
dashboard.view

pos.view
pos.create
pos.refund

customers.view
customers.create
customers.update

products.view
products.create
products.update
products.delete

inventory.view
inventory.adjust
inventory.receive

purchases.view
purchases.create
purchases.receive

orders.view
orders.create
orders.update
orders.cancel

invoices.view
invoices.create
invoices.void

payments.view
payments.create
payments.refund

expenses.view
expenses.create
expenses.update

reports.view
reports.export

tax.view
tax.manage

files.view
files.upload
files.delete

users.manage
roles.manage

settings.manage

audit.view
```

All permissions must be checked server-side.

---

# 38. Audit Logs

Record:

```text
USER_CREATED
ROLE_CHANGED
PERMISSION_CHANGED
PRODUCT_PRICE_CHANGED
INVENTORY_ADJUSTED
ORDER_STATUS_CHANGED
INVOICE_VOIDED
INVOICE_CANCELLED
PAYMENT_CREATED
REFUND_CREATED
EXPENSE_CREATED
EXPENSE_UPDATED
TAX_SETTING_CHANGED
BUSINESS_SETTING_CHANGED
FILE_DELETED
```

Fields:

```text
id
user_id
action
entity_type
entity_id
old_values
new_values
ip_address
user_agent
created_at
```

Do not log secrets.

---

# 39. Marketplace Integration

Future integrations:

```text
Shopee
TikTok Shop
```

Use an adapter architecture:

```text
Marketplace API
↓
Integration Adapter
↓
External Order
↓
Idempotency Check
↓
Customer Mapping
↓
Internal Order
↓
Inventory
↓
Payment/Settlement
↓
Reports
```

Store:

```text
source
external_order_id
external_status
synced_at
last_error
```

The same external order must never create duplicate internal orders.

---

# 40. Database Entities

Core entities:

```text
User
Role
Permission

BusinessProfile
TaxConfiguration
TaxRate
TaxPeriod

Customer
CustomerGroup

Category
Product
ProductPrice
ProductMaterial
Material

InventoryTransaction

Supplier
PurchaseOrder
PurchaseOrderItem
SupplierPayment

Quote
QuoteItem

Order
OrderItem
OrderStatusHistory

Invoice
InvoiceItem

PaymentMethod
Payment
Refund

ExpenseCategory
Expense

File
AuditLog
Setting

IntegrationConnection
ExternalOrder
IntegrationSyncLog
```

---

# 41. Relationships

```text
Customer
├── Orders
├── Quotes
├── Invoices
├── Payments
└── Files

Product
├── Category
├── Prices
└── Material Requirements

Material
└── Inventory Transactions

Supplier
├── Purchase Orders
└── Payments

Order
├── Customer
├── Items
├── Status History
├── Invoice
├── Payments
└── Files

Invoice
├── Customer
├── Order
├── Items
└── Payments

Purchase Order
├── Supplier
└── Items
```

---

# 42. PostgreSQL / Prisma Requirements

Use PostgreSQL with Prisma.

Use:

```text
Decimal for money
DateTime for timestamps
Enum for stable statuses
JSON/JSONB for flexible metadata
```

Indexes should cover frequently queried fields:

```text
customer_code
sku
order_number
invoice_number
purchase_order_number
created_at
status
customer_id
supplier_id
product_id
material_id
external_order_id
```

Use composite indexes based on real query patterns.

---

# 43. Document Numbering

Examples:

```text
ORD-2026-000001
INV-2026-000001
PO-2026-000001
QUO-2026-000001
EXP-2026-000001
```

Generation must be:

- server-side
- unique
- concurrency-safe
- auditable

---

# 44. Complete POS Example

Customer:

```text
Juan Dela Cruz
```

Product:

```text
Tarpaulin
```

Dimensions:

```text
3 × 4 ft
```

Rate:

```text
₱150/sq.ft.
```

Calculation:

```text
3 × 4 = 12 sq.ft.
12 × ₱150 = ₱1,800
```

Quantity:

```text
2
```

Total:

```text
₱3,600
```

Deposit:

```text
₱2,000
```

Balance:

```text
₱1,600
```

The system records:

```text
Order
Invoice
Payment
Inventory Usage
Customer History
Audit Event
```

---

# 45. Inventory Example

For the same order:

```text
2 × 3 × 4 ft
= 24 sq.ft.
```

If the product recipe requires tarpaulin:

```text
Inventory movement:
-24 sq.ft.
Reference:
Order #...
```

If the order is cancelled after material consumption, use a reversal/return workflow instead of editing the original inventory movement.

---

# 46. Purchase Example

Purchase:

```text
Supplier: ABC Printing Supplies
Material: Tarpaulin
Quantity: 1,000 sq.ft.
Unit Cost: ₱20
Total: ₱20,000
```

When received:

```text
Inventory +1,000 sq.ft.
```

Create the corresponding inventory movement linked to the purchase receipt.

---

# 47. Customer Balance Example

Invoice:

```text
₱5,000
```

Payments:

```text
₱2,000
₱1,500
```

Balance:

```text
₱1,500
```

The balance must be derived/validated from invoice amount, completed payments, refunds and adjustments.

---

# 48. Core Business Rules

1. Historical transaction prices never change when catalog prices change.
2. Inventory changes require ledger movements.
3. Finalized financial records are not silently edited/deleted.
4. Refunds are separate transactions.
5. Tax configuration preserves historical reporting.
6. Every report has traceable source transactions.
7. Authorization is server-side.
8. External orders are idempotent.
9. Document numbers are generated server-side.
10. POS totals are calculated server-side.
11. Inventory and financial mutations use database transactions.
12. Sensitive actions require appropriate permissions.
13. Audit logs preserve important business history.

---

# 49. Security

Implement:

- authentication
- authorization
- server-side validation
- secure sessions
- password hashing
- rate limiting where appropriate
- secure file handling
- private file storage
- audit logging
- environment secrets

Never commit:

```text
DATABASE_URL
AUTH_SECRET
API keys
Shopee credentials
TikTok credentials
Payment credentials
```

---

# 50. Performance

Use:

- PostgreSQL indexes
- server-side pagination
- server-side filtering
- aggregation queries
- eager loading
- caching only when justified

Avoid N+1 queries.

Large reports may later use background processing or precomputed summaries.

---

# 51. UI/UX

The system should be:

- professional
- clean
- responsive
- accessible
- desktop-first
- fast

Use shadcn/ui consistently.

POS should minimize clicks.

Forms must provide clear validation.

Lists must have:

- search
- filtering
- sorting
- pagination
- loading state
- empty state
- error state

Destructive actions require confirmation.

---

# 52. Seed Data

Development seed should include:

## Users

```text
Admin
Cashier
Designer
Production
Inventory
Accountant
```

## Products

```text
Tarpaulin
Business Cards
Sticker
Lanyard
T-Shirt
Mug
Photocopy
Lamination
```

## Materials

```text
Tarpaulin
Vinyl
Bond Paper
Photo Paper
Ink
Lamination Film
Blank T-Shirt
Blank Mug
```

## Payment Methods

```text
Cash
GCash
Maya
Bank Transfer
Card
```

Use fake data only.

---

# 53. Testing

## Unit Tests

Test:

- pricing
- tax calculations
- inventory calculations
- payment balances
- order transitions
- report aggregation

## Integration Tests

Test:

- Prisma transactions
- POS
- inventory deduction
- invoice creation
- refunds
- purchase receiving

## E2E Tests

### POS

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

### Purchasing

```text
Supplier
→ Purchase Order
→ Receive
→ Inventory
```

### Orders

```text
Create
→ Change Status
→ Verify History
```

### Reporting

```text
Create Transactions
→ Generate Report
→ Verify Totals
```

---

# 54. MVP Scope

## Must Have

```text
Authentication
Roles
Permissions

Dashboard

Customers

Products
Categories
Pricing

Materials
Inventory

Suppliers
Purchases

Orders
Production Workflow

POS

Invoices
Payments
Refunds

Expenses

Sales Reports
Inventory Reports
Financial Reports

Tax Configuration
Quarterly Reports
Annual Reports

Files
Audit Logs
```

## Later

```text
Shopee
TikTok Shop
Advanced BOM
Barcode Scanning
Notifications
Multi-Branch
Multi-Company
Customer Portal
Online Ordering
Delivery
Payroll
Advanced Accounting
```

---

# 55. Development Phases

## Phase 1 — Foundation

Implement:

- Next.js
- TypeScript strict
- PostgreSQL
- Prisma
- Tailwind
- shadcn/ui
- base dashboard layout
- environment validation
- test setup

Acceptance:

```bash
npm run build
npm run lint
npx tsc --noEmit
npx prisma validate
```

## Phase 2 — Authentication

- login
- logout
- sessions
- protected routes
- users
- roles
- permissions
- admin seed

## Phase 3 — Business Configuration

- business profile
- tax settings
- invoice numbering
- POS configuration

## Phase 4 — Customers

- CRUD
- search
- filters
- profile
- history
- balance

## Phase 5 — Catalog

- categories
- products
- services
- pricing
- material relationships

## Phase 6 — Inventory

- materials
- stock
- movement ledger
- adjustments
- low-stock alerts
- inventory reports

## Phase 7 — Purchasing

- suppliers
- purchase orders
- receiving
- supplier payments

## Phase 8 — Orders

- orders
- items
- status workflow
- production board
- files

## Phase 9 — POS

- product search
- cart
- dimensions
- pricing
- discounts
- tax
- payments
- invoices
- inventory consumption

## Phase 10 — Finance

- expenses
- receivables
- payables
- financial summaries

## Phase 11 — Reports

- daily sales
- monthly sales
- annual sales
- product reports
- customer reports
- payment reports
- inventory reports
- expense reports

## Phase 12 — BIR-Ready Reporting

- tax configuration
- tax periods
- quarterly reports
- annual reports
- exports
- traceability

## Phase 13 — Security/Audit

- audit logs
- permission review
- file security
- sensitive action review

## Phase 14 — Integrations

- integration framework
- Shopee adapter
- TikTok adapter
- webhooks
- synchronization
- retry
- idempotency
- sync logs

## Phase 15 — Production

- deployment
- backups
- monitoring
- performance
- restore testing

---

# 56. Acceptance Criteria

The MVP is successful when:

1. Admin can configure business information.
2. Admin can manage users and roles.
3. Cashier can create customers.
4. Admin can create products.
5. Admin can create materials.
6. Inventory movements are recorded.
7. Purchases increase inventory.
8. POS supports dimension-based printing.
9. POS accepts deposits.
10. POS creates orders.
11. POS creates invoices.
12. POS records payments.
13. Inventory is correctly consumed.
14. Customer history updates.
15. Orders move through production workflow.
16. Expenses can be recorded.
17. Receivables can be tracked.
18. Reports can be filtered and exported.
19. Quarterly reports can be generated.
20. Annual reports can be generated.
21. Report totals can be traced to source transactions.
22. Refunds are auditable.
23. Invoice voids are auditable.
24. Inventory adjustments are auditable.
25. Unauthorized users cannot perform restricted actions.
26. Critical workflows have automated tests.
27. Production build passes.

---

# 57. Example Complete Transaction

```text
Customer walks in
        ↓
Cashier searches customer
        ↓
Customer selected
        ↓
Cashier opens POS
        ↓
Selects Tarpaulin
        ↓
Enters 3 ft × 4 ft
        ↓
12 sq.ft. × ₱150
= ₱1,800
        ↓
Quantity = 2
        ↓
Total = ₱3,600
        ↓
Customer pays ₱2,000
        ↓
Order created
        ↓
Invoice created
        ↓
Payment recorded
        ↓
Balance = ₱1,600
        ↓
Material usage recorded
        ↓
Production
        ↓
Printing
        ↓
Quality Check
        ↓
Ready for Pickup
        ↓
Customer pays ₱1,600
        ↓
Invoice fully paid
        ↓
Order completed
        ↓
Available in:
Sales
Customer History
Payments
Inventory
Financial Reports
Tax/BIR Reports
Audit Log
```

---

# 58. Marketplace Architecture

```text
Marketplace
     ↓
Webhook/API
     ↓
Integration Adapter
     ↓
External Order
     ↓
Idempotency Check
     ↓
Customer Mapping
     ↓
Internal Order
     ↓
Internal Inventory
     ↓
Payment/Settlement
     ↓
Reports
```

External order IDs must be unique per integration.

---

# 59. Deployment

Potential architecture:

```text
Next.js
    ↓
Production Hosting / VPS
    ↓
Managed PostgreSQL
    ↓
Private File/Object Storage
```

Possible deployment models include managed Next.js hosting, VPS, or Docker.

The provider can be selected later.

---

# 60. Environment Variables

Use `.env.example`.

Potential variables:

```env
DATABASE_URL=
AUTH_SECRET=
NEXT_PUBLIC_APP_URL=

STORAGE_PROVIDER=
STORAGE_BUCKET=
STORAGE_REGION=
STORAGE_ACCESS_KEY=
STORAGE_SECRET_KEY=

EMAIL_PROVIDER=
EMAIL_API_KEY=

SHOPEE_CLIENT_ID=
SHOPEE_CLIENT_SECRET=

TIKTOK_CLIENT_ID=
TIKTOK_CLIENT_SECRET=
```

Only include variables actually required by the implemented features.

Never commit `.env`.

---

# 61. Backup

Production must have:

- automated PostgreSQL backups
- retention policy
- file backups
- restore testing
- recovery documentation

A backup is not considered reliable until restoration has been tested.

---

# 62. Documentation

Maintain:

```text
README.md
CLAUDE.md
PROJECT_SPEC.md
DATABASE.md
BIR_REQUIREMENTS.md
DEVELOPMENT_PLAN.md
```

`DATABASE.md` documents the actual implemented schema.

`BIR_REQUIREMENTS.md` documents verified tax/reporting requirements and their source/date.

`DEVELOPMENT_PLAN.md` tracks implementation progress.

---

# 63. Final Product Principle

This application should become the operational source of truth for the printing business.

Priority:

```text
1. Data Integrity
2. Financial Accuracy
3. Inventory Accuracy
4. Security
5. Auditability
6. Usability
7. Reporting
8. Integrations
9. Extensibility
```

Build incrementally and verify every critical workflow.
