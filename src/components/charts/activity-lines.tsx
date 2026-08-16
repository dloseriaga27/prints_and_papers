"use client";

import { useId } from "react";
import {
  Area,
  AreaChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";

import { ChartTooltip } from "./chart-tooltip";

/**
 * Records added per month — customers and products.
 *
 * Two series on **one** axis, because both are plain counts. This is the slot
 * the reference gives to a balance curve; until orders exist there is no
 * revenue to plot, and two counts on a shared scale is the honest thing that
 * fits the form. A second y-axis would be the classic dual-axis mistake.
 *
 * Areas rather than bare lines, with the fill fading to nothing — it gives the
 * chart the weight the reference has without the fill ever getting dense enough
 * to obscure the series underneath it where they overlap.
 */

export type ActivityPoint = {
  month: string;
  label: string;
  customers: number;
  products: number;
};

const SERIES = [
  { key: "customers", name: "Customers", color: "var(--chart-1)" },
  { key: "products", name: "Products", color: "var(--chart-2)" },
] as const;

export function ActivityLines({ data }: { data: ActivityPoint[] }) {
  // Gradient ids must be unique per instance, or a second chart on the page
  // paints from the first one's defs.
  const id = useId();

  const isEmpty = data.every(
    (point) => point.customers === 0 && point.products === 0,
  );

  return (
    <div className="space-y-4">
      {/* Two series always carry a legend — identity must never be colour
          alone. */}
      <div className="flex flex-wrap items-center gap-5">
        {SERIES.map((series) => (
          <span key={series.key} className="flex items-center gap-2 text-xs">
            <span
              className="h-2.5 w-6 rounded-full"
              style={{ backgroundColor: series.color }}
              aria-hidden="true"
            />
            <span className="text-muted-foreground">{series.name}</span>
          </span>
        ))}
      </div>

      <div className="relative h-64">
        <ResponsiveContainer width="100%" height="100%">
          <AreaChart
            data={data}
            margin={{ top: 8, right: 12, bottom: 0, left: -18 }}
          >
            <defs>
              {SERIES.map((series) => (
                <linearGradient
                  key={series.key}
                  id={`${series.key}-${id}`}
                  x1="0"
                  y1="0"
                  x2="0"
                  y2="1"
                >
                  <stop
                    offset="0%"
                    stopColor={series.color}
                    stopOpacity={0.28}
                  />
                  <stop
                    offset="100%"
                    stopColor={series.color}
                    stopOpacity={0}
                  />
                </linearGradient>
              ))}
            </defs>

            <CartesianGrid
              vertical={false}
              stroke="var(--border)"
              strokeDasharray="2 6"
            />
            <XAxis
              dataKey="label"
              tickLine={false}
              axisLine={false}
              tick={{ fontSize: 12 }}
              dy={8}
            />
            <YAxis
              allowDecimals={false}
              tickLine={false}
              axisLine={false}
              tick={{ fontSize: 12 }}
              width={44}
            />
            <Tooltip
              cursor={{
                stroke: "var(--border)",
                strokeWidth: 1,
                strokeDasharray: "3 3",
              }}
              content={({ active, payload, label }) => {
                if (!active || payload === undefined) {
                  return null;
                }

                return (
                  <ChartTooltip
                    label={String(label)}
                    rows={SERIES.map((series) => ({
                      name: series.name,
                      value: String(
                        payload.find((item) => item.dataKey === series.key)
                          ?.value ?? 0,
                      ),
                      color: series.color,
                    }))}
                  />
                );
              }}
            />

            {SERIES.map((series) => (
              <Area
                key={series.key}
                type="monotone"
                dataKey={series.key}
                name={series.name}
                stroke={series.color}
                strokeWidth={2.5}
                fill={`url(#${series.key}-${id})`}
                // ≥8px markers, ringed in the surface colour so overlapping
                // points stay separable where the two series cross.
                dot={{
                  r: 4,
                  fill: series.color,
                  stroke: "var(--card)",
                  strokeWidth: 2,
                }}
                activeDot={{
                  r: 6,
                  fill: series.color,
                  stroke: "var(--card)",
                  strokeWidth: 2,
                }}
              />
            ))}
          </AreaChart>
        </ResponsiveContainer>

        {isEmpty ? (
          <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
            <p className="rounded-field bg-card/85 px-3 py-1.5 text-sm text-muted-foreground">
              Nothing recorded in this window yet.
            </p>
          </div>
        ) : null}
      </div>
    </div>
  );
}
