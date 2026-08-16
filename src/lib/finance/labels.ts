import type { ExpenseCategory, PaymentMethod } from "@/generated/prisma/enums";

/**
 * Display labels for finance.
 *
 * Client-safe: the enum imports are type-only and erased at build, so a client
 * component can take them without dragging Prisma into the browser bundle.
 */

export const EXPENSE_CATEGORY_LABELS: Record<ExpenseCategory, string> = {
  RENT: "Rent",
  ELECTRICITY: "Electricity",
  INTERNET: "Internet",
  SALARIES: "Salaries",
  MATERIALS: "Materials",
  INK: "Ink",
  EQUIPMENT: "Equipment",
  MAINTENANCE: "Maintenance",
  TRANSPORTATION: "Transportation",
  DELIVERY: "Delivery",
  ADVERTISING: "Advertising",
  SOFTWARE: "Software",
  BANK_FEES: "Bank fees",
  MARKETPLACE_FEES: "Marketplace fees",
  OTHER: "Other",
};

export const PAYMENT_METHOD_LABELS: Record<PaymentMethod, string> = {
  CASH: "Cash",
  GCASH: "GCash",
  MAYA: "Maya",
  BANK_TRANSFER: "Bank transfer",
  CARD: "Card",
  SHOPEE: "Shopee",
  TIKTOK_SHOP: "TikTok Shop",
  OTHER: "Other",
};

export function methodLabel(method: string): string {
  return (PAYMENT_METHOD_LABELS as Record<string, string>)[method] ?? method;
}

export function categoryLabel(category: string): string {
  return (
    (EXPENSE_CATEGORY_LABELS as Record<string, string>)[category] ?? category
  );
}
