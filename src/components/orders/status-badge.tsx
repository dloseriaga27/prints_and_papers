import type { OrderStatus } from "@/generated/prisma/enums";
import { ORDER_STATUS_TONES } from "@/lib/orders/labels";
import { ORDER_STATUS_LABELS } from "@/lib/orders/status";
import { cn } from "@/lib/utils";

/**
 * Order status.
 *
 * Not the shared `Badge`, which has no success or warning variant. Magenta is
 * reserved for failures, so only CANCELLED and REFUNDED get it — an order on
 * hold is yellow, because someone is waiting, not because something broke.
 */

const TONE_CLASS: Record<string, string> = {
  muted: "bg-muted text-muted-foreground",
  cyan: "bg-ink-cyan-soft text-ink-cyan",
  yellow: "bg-ink-yellow-soft text-ink-yellow",
  success: "bg-success-soft text-success",
  destructive: "bg-ink-magenta-soft text-destructive",
};

export function OrderStatusBadge({
  status,
  className,
}: {
  status: OrderStatus;
  className?: string;
}) {
  const tone = ORDER_STATUS_TONES[status] ?? "muted";

  return (
    <span
      className={cn(
        "inline-flex items-center rounded-full px-2 py-0.5 text-xs font-semibold whitespace-nowrap",
        TONE_CLASS[tone],
        className,
      )}
    >
      {ORDER_STATUS_LABELS[status]}
    </span>
  );
}
