import type { OrderPriority, OrderSource } from "@/generated/prisma/enums";

/**
 * Display labels for orders.
 *
 * Client-safe: the enum imports are type-only and erased at build. The status
 * labels live in `status.ts`, which is equally free of runtime imports, so a
 * client component can take them from there.
 */

export const ORDER_SOURCE_LABELS: Record<OrderSource, string> = {
  POS: "Point of sale",
  WALK_IN: "Walk-in",
  WEBSITE: "Website",
  SHOPEE: "Shopee",
  TIKTOK_SHOP: "TikTok Shop",
  MANUAL: "Manual",
};

export const ORDER_PRIORITY_LABELS: Record<OrderPriority, string> = {
  NORMAL: "Normal",
  RUSH: "Rush",
};

/**
 * Badge tone per status.
 *
 * Magenta (`destructive`) is reserved for failures, so only CANCELLED and
 * REFUNDED get it. Work in progress is cyan, waiting-on-someone is yellow, and
 * finished is green.
 */
export const ORDER_STATUS_TONES: Record<
  string,
  "muted" | "cyan" | "yellow" | "success" | "destructive"
> = {
  QUOTE: "muted",
  PENDING_PAYMENT: "yellow",
  DEPOSIT_PAID: "yellow",
  PAID: "success",
  FOR_DESIGN: "cyan",
  DESIGN_APPROVED: "cyan",
  FOR_PRINTING: "cyan",
  PRINTING: "cyan",
  QUALITY_CHECK: "yellow",
  READY_FOR_PICKUP: "success",
  COMPLETED: "success",
  ON_HOLD: "yellow",
  CANCELLED: "destructive",
  REFUNDED: "destructive",
};
