"use client";

import { Cell, Pie, PieChart, ResponsiveContainer, Tooltip } from "recharts";

import { ChartTooltip } from "./chart-tooltip";

/**
 * Customer mix by type.
 *
 * A donut is defensible here because the parts genuinely sum to the whole and
 * there are few of them. Anything past the four validated series folds into
 * "Other" rather than inventing a fifth hue, and every slice is also named in
 * the legend, so identity never depends on colour alone.
 */

const SERIES = [
  "var(--chart-1)",
  "var(--chart-2)",
  "var(--chart-3)",
  "var(--chart-4)",
] as const;

const OTHER = "var(--chart-5)";

const TYPE_LABELS: Record<string, string> = {
  INDIVIDUAL: "Individual",
  BUSINESS: "Business",
  GOVERNMENT: "Government",
  WALK_IN: "Walk-in",
  ONLINE: "Online",
  MARKETPLACE: "Marketplace",
};

export function CustomerMix({
  data,
}: {
  data: { type: string; count: number }[];
}) {
  const total = data.reduce((sum, row) => sum + row.count, 0);

  if (total === 0) {
    return (
      <p className="py-10 text-center text-sm text-muted-foreground">
        No customers yet.
      </p>
    );
  }

  const named = data.map((row) => ({
    name: TYPE_LABELS[row.type] ?? row.type,
    count: row.count,
  }));

  const head = named.slice(0, SERIES.length);
  const tail = named.slice(SERIES.length);

  const slices = [
    ...head.map((row, index) => ({ ...row, color: SERIES[index] ?? OTHER })),
    ...(tail.length === 0
      ? []
      : [
          {
            name: "Other",
            count: tail.reduce((sum, row) => sum + row.count, 0),
            color: OTHER,
          },
        ]),
  ];

  return (
    <div className="flex flex-col gap-4 sm:flex-row sm:items-center">
      <div className="relative h-44 w-full sm:w-44">
        <ResponsiveContainer width="100%" height="100%">
          <PieChart>
            <Tooltip
              content={({ active, payload }) => {
                const point = payload?.[0]?.payload as
                  | { name: string; count: number; color: string }
                  | undefined;

                if (!active || point === undefined) {
                  return null;
                }

                const share = Math.round((point.count / total) * 100);

                return (
                  <ChartTooltip
                    label={point.name}
                    rows={[
                      {
                        name: "Customers",
                        value: `${point.count} (${share}%)`,
                        color: point.color,
                      },
                    ]}
                  />
                );
              }}
            />
            <Pie
              data={slices}
              dataKey="count"
              nameKey="name"
              innerRadius="62%"
              outerRadius="94%"
              // A 2px surface gap between segments, so adjacent fills read as
              // separate marks rather than one continuous ring.
              paddingAngle={2}
              stroke="var(--card)"
              strokeWidth={2}
            >
              {slices.map((slice) => (
                <Cell key={slice.name} fill={slice.color} />
              ))}
            </Pie>
          </PieChart>
        </ResponsiveContainer>

        <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center">
          <span className="text-2xl font-semibold tabular-nums">{total}</span>
          <span className="text-[0.7rem] text-muted-foreground">customers</span>
        </div>
      </div>

      <ul className="flex flex-1 flex-col gap-2">
        {slices.map((slice) => (
          <li key={slice.name} className="flex items-center gap-2 text-sm">
            <span
              className="size-2.5 shrink-0 rounded-[3px]"
              style={{ backgroundColor: slice.color }}
              aria-hidden="true"
            />
            <span className="text-muted-foreground">{slice.name}</span>
            <span className="ml-auto font-medium tabular-nums">
              {slice.count}
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}
