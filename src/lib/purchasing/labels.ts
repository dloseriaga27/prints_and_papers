import type { PurchaseOrderStatus } from "@/generated/prisma/enums";

/**
 * Display labels for purchasing.
 *
 * Client-safe: the enum import is type-only and erased at build, so this module
 * carries no runtime dependency on Prisma. Importing `orders.ts` from a client
 * component would pull `node:module` into the browser bundle, which Turbopack
 * rejects — the same split as `catalog/labels.ts` and `inventory/labels.ts`.
 */

export const PURCHASE_ORDER_STATUS_LABELS: Record<PurchaseOrderStatus, string> =
  {
    DRAFT: "Draft",
    ORDERED: "Ordered",
    PARTIALLY_RECEIVED: "Partially received",
    RECEIVED: "Received",
    CANCELLED: "Cancelled",
  };

/** Badge tone per status. Magenta is reserved for failures — see globals.css. */
export const PURCHASE_ORDER_STATUS_TONES: Record<
  PurchaseOrderStatus,
  "muted" | "cyan" | "yellow" | "success" | "destructive"
> = {
  DRAFT: "muted",
  ORDERED: "cyan",
  PARTIALLY_RECEIVED: "yellow",
  RECEIVED: "success",
  CANCELLED: "destructive",
};

export function purchaseOrderStatusLabel(status: string): string {
  return (
    (PURCHASE_ORDER_STATUS_LABELS as Record<string, string>)[status] ?? status
  );
}
