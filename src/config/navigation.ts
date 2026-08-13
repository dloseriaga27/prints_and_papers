import type { LucideIcon } from "lucide-react";
import {
  Banknote,
  BarChart3,
  Boxes,
  ClipboardList,
  CreditCard,
  FileText,
  FolderOpen,
  LayoutDashboard,
  Package,
  Receipt,
  ScrollText,
  Settings,
  ShoppingCart,
  Truck,
  Users,
  UsersRound,
  Wallet,
} from "lucide-react";

import type { Permission } from "@/lib/permissions/permissions";

export type NavItem = {
  label: string;
  href: string;
  icon: LucideIcon;
  /** Hidden entirely from users without this permission. */
  permission: Permission;
  /**
   * False until the route is actually implemented. Unbuilt items render as
   * disabled rather than as links that 404.
   */
  ready: boolean;
};

export type NavSection = {
  label: string | null;
  items: NavItem[];
};

/**
 * Mirrors the main navigation in PROJECT_SPEC.md §2. Visibility is a UI
 * convenience only — hiding a link is never an authorization control. Every
 * destination enforces its own permission server-side.
 */
export const NAVIGATION: NavSection[] = [
  {
    label: null,
    items: [
      {
        label: "Dashboard",
        href: "/dashboard",
        icon: LayoutDashboard,
        permission: "dashboard.view",
        ready: true,
      },
    ],
  },
  {
    label: "Sales",
    items: [
      { label: "POS", href: "/pos", icon: ShoppingCart, permission: "pos.view", ready: false },
      { label: "Orders", href: "/orders", icon: ClipboardList, permission: "orders.view", ready: false },
      { label: "Invoices", href: "/invoices", icon: FileText, permission: "invoices.view", ready: false },
      { label: "Payments", href: "/payments", icon: CreditCard, permission: "payments.view", ready: false },
    ],
  },
  {
    label: "Customers",
    items: [
      { label: "Customers", href: "/customers", icon: Users, permission: "customers.view", ready: false },
    ],
  },
  {
    label: "Catalog",
    items: [
      { label: "Products", href: "/products", icon: Package, permission: "products.view", ready: false },
    ],
  },
  {
    label: "Inventory",
    items: [
      { label: "Materials", href: "/inventory", icon: Boxes, permission: "inventory.view", ready: false },
    ],
  },
  {
    label: "Purchasing",
    items: [
      { label: "Suppliers", href: "/purchasing", icon: Truck, permission: "purchases.view", ready: false },
    ],
  },
  {
    label: "Finance",
    items: [
      { label: "Expenses", href: "/expenses", icon: Wallet, permission: "expenses.view", ready: false },
      { label: "Reports", href: "/reports", icon: BarChart3, permission: "reports.view", ready: false },
      { label: "Tax / BIR", href: "/bir", icon: Receipt, permission: "tax.view", ready: false },
    ],
  },
  {
    label: "Administration",
    items: [
      { label: "Files", href: "/files", icon: FolderOpen, permission: "files.view", ready: false },
      { label: "Users", href: "/users", icon: UsersRound, permission: "users.manage", ready: false },
      { label: "Settings", href: "/settings", icon: Settings, permission: "settings.manage", ready: false },
      { label: "Audit log", href: "/audit", icon: ScrollText, permission: "audit.view", ready: false },
      { label: "Accounts", href: "/accounts", icon: Banknote, permission: "reports.view", ready: false },
    ],
  },
];
