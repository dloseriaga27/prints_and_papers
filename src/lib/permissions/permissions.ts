/**
 * The permission catalogue (PROJECT_SPEC.md §37).
 *
 * Permissions are stored as rows so they can be reassigned at runtime via
 * `roles.manage`. This file is the source of truth for which keys *exist* and
 * what the seeded defaults are — it is not itself an authorization check.
 *
 * Authorization is always enforced server-side, next to the data. See
 * `src/lib/auth/dal.ts`.
 */

export const PERMISSIONS = [
  "dashboard.view",

  "pos.view",
  "pos.create",
  "pos.refund",

  "customers.view",
  "customers.create",
  "customers.update",

  "products.view",
  "products.create",
  "products.update",
  "products.delete",

  "inventory.view",
  "inventory.adjust",
  "inventory.receive",

  "purchases.view",
  "purchases.create",
  "purchases.receive",

  "orders.view",
  "orders.create",
  "orders.update",
  "orders.cancel",

  "invoices.view",
  "invoices.create",
  "invoices.void",

  "payments.view",
  "payments.create",
  "payments.refund",

  "expenses.view",
  "expenses.create",
  "expenses.update",

  "reports.view",
  "reports.export",

  "tax.view",
  "tax.manage",

  "files.view",
  "files.upload",
  "files.delete",

  "users.manage",
  "roles.manage",

  "settings.manage",

  "audit.view",

  "integrations.view",
  "integrations.manage",
] as const;

export type Permission = (typeof PERMISSIONS)[number];

/** Human-readable descriptions, used when seeding and in the roles UI. */
export const PERMISSION_DESCRIPTIONS: Record<Permission, string> = {
  "dashboard.view": "View the dashboard",

  "pos.view": "Open the point of sale",
  "pos.create": "Complete a point-of-sale transaction",
  "pos.refund": "Issue a refund from the point of sale",

  "customers.view": "View customers",
  "customers.create": "Create customers",
  "customers.update": "Edit customers",

  "products.view": "View products and services",
  "products.create": "Create products and services",
  "products.update": "Edit products, services and prices",
  "products.delete": "Delete products and services",

  "inventory.view": "View stock levels and movements",
  "inventory.adjust": "Record inventory adjustments",
  "inventory.receive": "Receive stock into inventory",

  "purchases.view": "View suppliers and purchase orders",
  "purchases.create": "Create purchase orders",
  "purchases.receive": "Receive purchase orders",

  "orders.view": "View orders",
  "orders.create": "Create orders",
  "orders.update": "Edit orders and change order status",
  "orders.cancel": "Cancel orders",

  "invoices.view": "View invoices",
  "invoices.create": "Create invoices",
  "invoices.void": "Void invoices",

  "payments.view": "View payments",
  "payments.create": "Record payments",
  "payments.refund": "Process refunds",

  "expenses.view": "View expenses",
  "expenses.create": "Record expenses",
  "expenses.update": "Edit expenses",

  "reports.view": "View reports",
  "reports.export": "Export reports",

  "tax.view": "View tax configuration and tax reports",
  "tax.manage": "Change tax configuration",

  "files.view": "View and download files",
  "files.upload": "Upload files",
  "files.delete": "Delete files",

  "users.manage": "Create and manage users",
  "roles.manage": "Create and manage roles and permissions",

  "settings.manage": "Change business and system settings",

  "audit.view": "View the audit log",
  "integrations.view": "View marketplace integrations",
  "integrations.manage": "Connect and configure marketplace integrations",
};

export const ROLES = [
  "ADMIN",
  "MANAGER",
  "CASHIER",
  "DESIGNER",
  "PRODUCTION",
  "INVENTORY",
  "ACCOUNTANT",
] as const;

export type RoleName = (typeof ROLES)[number];

export const ROLE_DESCRIPTIONS: Record<RoleName, string> = {
  ADMIN: "Full access, including users, roles, tax and system settings",
  MANAGER: "Full day-to-day operations and reporting, excluding system administration",
  CASHIER: "Point of sale, customers, orders and payment collection",
  DESIGNER: "Design queue: order details and design files",
  PRODUCTION: "Production queue: order status and material usage",
  INVENTORY: "Stock control, purchasing and receiving",
  ACCOUNTANT: "Invoices, payments, expenses, tax and financial reporting",
};

/**
 * Seeded role → permission defaults.
 *
 * These are starting points, not policy. Once seeded, an administrator can
 * change any role's permissions through the UI, and the database — not this
 * file — becomes authoritative.
 */
export const DEFAULT_ROLE_PERMISSIONS: Record<RoleName, readonly Permission[]> =
  {
    // Everything. Kept as a spread of the catalogue so a newly added
    // permission is never accidentally withheld from administrators.
    ADMIN: PERMISSIONS,

    MANAGER: [
      "dashboard.view",
      "pos.view",
      "pos.create",
      "pos.refund",
      "customers.view",
      "customers.create",
      "customers.update",
      "products.view",
      "products.create",
      "products.update",
      "products.delete",
      "inventory.view",
      "inventory.adjust",
      "inventory.receive",
      "purchases.view",
      "purchases.create",
      "purchases.receive",
      "orders.view",
      "orders.create",
      "orders.update",
      "orders.cancel",
      "invoices.view",
      "invoices.create",
      "invoices.void",
      "payments.view",
      "payments.create",
      "payments.refund",
      "expenses.view",
      "expenses.create",
      "expenses.update",
      "reports.view",
      "reports.export",
      "tax.view",
      "files.view",
      "files.upload",
      "files.delete",
      "audit.view",
      "integrations.view",
      "integrations.manage",
    ],

    CASHIER: [
      "dashboard.view",
      "pos.view",
      "pos.create",
      "customers.view",
      "customers.create",
      "customers.update",
      "products.view",
      "orders.view",
      "orders.create",
      "invoices.view",
      "invoices.create",
      "payments.view",
      "payments.create",
      "files.view",
      "files.upload",
    ],

    DESIGNER: [
      "dashboard.view",
      "customers.view",
      "products.view",
      "orders.view",
      "orders.update",
      "files.view",
      "files.upload",
    ],

    PRODUCTION: [
      "dashboard.view",
      "products.view",
      "orders.view",
      "orders.update",
      "inventory.view",
      "files.view",
    ],

    INVENTORY: [
      "dashboard.view",
      "products.view",
      "inventory.view",
      "inventory.adjust",
      "inventory.receive",
      "purchases.view",
      "purchases.create",
      "purchases.receive",
      "reports.view",
    ],

    ACCOUNTANT: [
      "dashboard.view",
      "customers.view",
      "orders.view",
      "invoices.view",
      "payments.view",
      "expenses.view",
      "expenses.create",
      "expenses.update",
      "reports.view",
      "reports.export",
      "tax.view",
      "tax.manage",
      "audit.view",
      "integrations.view",
    ],
  };
