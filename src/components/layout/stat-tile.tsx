import Link from "next/link";

import { cn } from "@/lib/utils";

/**
 * A headline figure.
 *
 * Two treatments, as in the reference: `accent` is a filled gradient card that
 * carries the primary ink, `plain` is white. Alternating them across a row
 * gives the strip its rhythm — but the accent is reserved for the figures worth
 * looking at first, not sprinkled for decoration.
 *
 * A tile is the right form for one number with no trend to plot; a two-point
 * line would be noise.
 */
export function StatTile({
  label,
  value,
  hint,
  icon: Icon,
  variant = "plain",
  tone = "cyan",
  href,
  trend,
}: {
  label: string;
  value: string;
  hint?: string;
  icon: React.ComponentType<{ className?: string }>;
  variant?: "plain" | "accent";
  tone?: "cyan" | "yellow" | "key" | "green";
  href?: string;
  trend?: React.ReactNode;
}) {
  const tones = {
    cyan: "bg-ink-cyan-soft text-ink-cyan",
    yellow: "bg-ink-yellow-soft text-ink-yellow",
    key: "bg-ink-key-soft text-ink-key",
    green: "bg-success-soft text-success",
  } as const;

  const accent = variant === "accent";

  const body = (
    <>
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p
            className={cn(
              "truncate text-sm font-medium",
              accent ? "text-white/75" : "text-muted-foreground",
            )}
          >
            {label}
          </p>
          <div className="mt-2 flex items-baseline gap-2">
            <p className="text-[1.7rem] leading-none font-bold tabular-nums tracking-tight">
              {value}
            </p>
            {trend}
          </div>
        </div>

        <span
          className={cn(
            "flex size-11 shrink-0 items-center justify-center rounded-card",
            accent ? "bg-white/20 text-white" : tones[tone],
          )}
          aria-hidden="true"
        >
          <Icon className="size-5" />
        </span>
      </div>

      {hint === undefined ? null : (
        <p
          className={cn(
            "mt-3 text-xs",
            accent ? "text-white/70" : "text-muted-foreground",
          )}
        >
          {hint}
        </p>
      )}
    </>
  );

  const shell = cn(
    "relative block overflow-hidden rounded-card p-5 transition-shadow",
    accent
      ? "text-white shadow-accent"
      : "bg-card text-card-foreground shadow-card dark:ring-1 dark:ring-white/8",
    href === undefined ? "" : "hover:shadow-card-hover",
  );

  const inner = (
    <>
      {accent ? (
        <span
          className="absolute inset-0"
          style={{
            background: "linear-gradient(140deg, #0065B5 0%, #2195F2 100%)",
          }}
          aria-hidden="true"
        />
      ) : null}
      <span className="relative block">{body}</span>
    </>
  );

  if (href === undefined) {
    return <div className={shell}>{inner}</div>;
  }

  return (
    <Link href={href} className={cn(shell, "outline-none focus-visible:ring-3 focus-visible:ring-ring/50")}>
      {inner}
    </Link>
  );
}
