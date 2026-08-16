"use client";

import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  LabelList,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";

import { ChartTooltip } from "./chart-tooltip";

/**
 * Products per category.
 *
 * Horizontal bars, because the job is comparing magnitudes across named
 * categories and the names are long enough to need a full-width label. One
 * series, so one hue and no legend — the card title names it. Counts are
 * direct-labelled at the bar end, which removes the need for an x-axis.
 */
export function CategoryBars({
  data,
}: {
  data: { category: string; count: number }[];
}) {
  if (data.length === 0) {
    return (
      <p className="py-10 text-center text-sm text-muted-foreground">
        No active products yet.
      </p>
    );
  }

  // 34px a row keeps the bars thin and the gaps honest at any row count.
  const height = Math.max(160, data.length * 34 + 16);

  return (
    <div style={{ height }}>
      <ResponsiveContainer width="100%" height="100%">
        <BarChart
          data={data}
          layout="vertical"
          margin={{ top: 4, right: 40, bottom: 4, left: 4 }}
          barCategoryGap={10}
        >
          <CartesianGrid
            horizontal={false}
            stroke="var(--border)"
            strokeDasharray="2 4"
          />
          <XAxis type="number" hide />
          <YAxis
            type="category"
            dataKey="category"
            width={132}
            tickLine={false}
            axisLine={false}
            tick={{ fontSize: 12 }}
          />
          <Tooltip
            cursor={{ fill: "var(--muted)", opacity: 0.5 }}
            content={({ active, payload }) => {
              const point = payload?.[0]?.payload as
                | { category: string; count: number }
                | undefined;

              if (!active || point === undefined) {
                return null;
              }

              return (
                <ChartTooltip
                  label={point.category}
                  rows={[
                    {
                      name: "Products",
                      value: String(point.count),
                      color: "var(--chart-1)",
                    },
                  ]}
                />
              );
            }}
          />
          <Bar dataKey="count" radius={[0, 4, 4, 0]} barSize={14}>
            {data.map((row) => (
              <Cell key={row.category} fill="var(--chart-1)" />
            ))}
            <LabelList
              dataKey="count"
              position="right"
              offset={8}
              className="fill-muted-foreground"
              style={{ fontSize: 12, fontVariantNumeric: "tabular-nums" }}
            />
          </Bar>
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}
