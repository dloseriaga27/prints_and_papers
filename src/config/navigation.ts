import type { LucideIcon } from "lucide-react";
import {
  Banknote,
  BarChart3,
  Boxes,
  ClipboardList,
  CreditCard,
  FileText,
  FolderOpen,
  KanbanSquare,
  LayoutDashboard,
  Package,
  Plug,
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

/**
 * The ink a section's icons are tinted with.
 *
 * Drawn from the CMYK system in `globals.css`, and the two omissions are the
 * point: **magenta** means an error and **yellow** means something needs
 * attention, so neither can be spent on decoration — a permanently magenta
 * sidebar entry would teach people to ignore the one colour that must never be
 * ignored. That leaves cyan, its two press mixes, and key ink.
 */
export type NavAccent = "cyan" | "violet" | "green" | "key";

export type NavSection = {
  label: string | null;
  /** Grouping is carried by colour as well as by heading. */
  accent: NavAccent;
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
    accent: "cyan",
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
    accent: "violet",
    items: [
      { label: "POS", href: "/pos", icon: ShoppingCart, permission: "pos.view", ready: true },
      { label: "Sales", href: "/pos/sales", icon: Receipt, permission: "invoices.view", ready: true },
      { label: "Orders", href: "/orders", icon: ClipboardList, permission: "orders.view", ready: true },
      { label: "Production", href: "/orders/board", icon: KanbanSquare, permission: "orders.view", ready: true },
      { label: "Invoices", href: "/invoices", icon: FileText, permission: "invoices.view", ready: false },
      { label: "Payments", href: "/finance/payments", icon: CreditCard, permission: "payments.view", ready: true },
    ],
  },
  {
    label: "Customers",
    accent: "green",
    items: [
      { label: "Customers", href: "/customers", icon: Users, permission: "customers.view", ready: true },
    ],
  },
  {
    label: "Catalog",
    accent: "cyan",
    items: [
      { label: "Products", href: "/products", icon: Package, permission: "products.view", ready: true },
    ],
  },
  {
    label: "Inventory",
    accent: "key",
    items: [
      { label: "Materials", href: "/inventory", icon: Boxes, permission: "inventory.view", ready: true },
    ],
  },
  {
    label: "Purchasing",
    accent: "green",
    items: [
      { label: "Suppliers", href: "/suppliers", icon: Truck, permission: "purchases.view", ready: true },
      { label: "Purchase orders", href: "/purchasing", icon: ClipboardList, permission: "purchases.view", ready: true },
    ],
  },
  {
    label: "Finance",
    accent: "violet",
    items: [
      { label: "Expenses", href: "/finance/expenses", icon: Wallet, permission: "expenses.view", ready: true },
      { label: "Reports", href: "/reports", icon: BarChart3, permission: "reports.view", ready: true },
      { label: "Tax / BIR", href: "/bir", icon: Receipt, permission: "tax.view", ready: true },
    ],
  },
  {
    label: "Administration",
    accent: "key",
    items: [
      { label: "Files", href: "/files", icon: FolderOpen, permission: "files.view", ready: false },
      { label: "Users", href: "/users", icon: UsersRound, permission: "users.manage", ready: true },
      { label: "Settings", href: "/settings", icon: Settings, permission: "settings.manage", ready: true },
      { label: "Integrations", href: "/integrations", icon: Plug, permission: "integrations.view", ready: true },
      { label: "Audit log", href: "/audit", icon: ScrollText, permission: "audit.view", ready: true },
      { label: "Accounts", href: "/accounts", icon: Banknote, permission: "reports.view", ready: false },
    ],
  },
];
