"use client";

/**
 * Shared tooltip surface for every chart.
 *
 * Values and labels wear text tokens, never the series colour — the swatch
 * beside them carries identity. Text in a series colour is the classic
 * unreadable-at-small-size mistake.
 */
export function ChartTooltip({
  label,
  rows,
}: {
  label: string;
  rows: { name: string; value: string; color?: string }[];
}) {
  return (
    <div className="rounded-lg border bg-popover px-3 py-2 shadow-md">
      <p className="text-xs font-medium text-popover-foreground">{label}</p>
      <div className="mt-1.5 flex flex-col gap-1">
        {rows.map((row) => (
          <div key={row.name} className="flex items-center gap-2 text-xs">
            {row.color === undefined ? null : (
              <span
                className="size-2.5 shrink-0 rounded-[3px]"
                style={{ backgroundColor: row.color }}
                aria-hidden="true"
              />
            )}
            <span className="text-muted-foreground">{row.name}</span>
            <span className="ml-auto font-medium tabular-nums text-popover-foreground">
              {row.value}
            </span>
          </div>
        ))}
      </div>
    </div>
  );
}
