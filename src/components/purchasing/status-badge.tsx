import type { PurchaseOrderStatus } from "@/generated/prisma/enums";
import {
  PURCHASE_ORDER_STATUS_LABELS,
  PURCHASE_ORDER_STATUS_TONES,
} from "@/lib/purchasing/labels";
import { cn } from "@/lib/utils";

/**
 * Purchase order status.
 *
 * Not the shared `Badge`, which has no success or warning variant. Magenta is
 * reserved for failures, so only CANCELLED gets it — a partially received order
 * is yellow (waiting on someone), not an error.
 */

const TONE_CLASS: Record<
  (typeof PURCHASE_ORDER_STATUS_TONES)[PurchaseOrderStatus],
  string
> = {
  muted: "bg-muted text-muted-foreground",
  cyan: "bg-ink-cyan-soft text-ink-cyan",
  yellow: "bg-ink-yellow-soft text-ink-yellow",
  success: "bg-success-soft text-success",
  destructive: "bg-ink-magenta-soft text-destructive",
};

export function PurchaseOrderStatusBadge({
  status,
  className,
}: {
  status: PurchaseOrderStatus;
  className?: string;
}) {
  return (
    <span
      className={cn(
        "inline-flex items-center rounded-full px-2 py-0.5 text-xs font-semibold whitespace-nowrap",
        TONE_CLASS[PURCHASE_ORDER_STATUS_TONES[status]],
        className,
      )}
    >
      {PURCHASE_ORDER_STATUS_LABELS[status]}
    </span>
  );
}
