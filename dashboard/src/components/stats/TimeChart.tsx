"use client";

import { Area, AreaChart, CartesianGrid, Tooltip, XAxis, YAxis } from "recharts";
import { formatNumber } from "@/lib/utils";
import type { TimePoint } from "@/types/api";
import { ChartFrame, ChartTooltip, axisProps } from "./ChartFrame";
import { describeBuckets, peakOf } from "./buckets";

interface TimeChartProps {
  points: TimePoint[];
  /** Column name in the table, such as "Plays". */
  valueName: string;
  formatValue: (value: number) => string;
  /** Counts are whole and can be added up, averages are not. */
  isCount?: boolean;
}

export function TimeChart({ points, valueName, formatValue, isCount = false }: TimeChartProps) {
  const buckets = describeBuckets(points);
  const peak = peakOf(points);
  const total = points.reduce((sum, point) => sum + point.value, 0);
  const summary = [
    isCount && `${formatValue(total)} in total.`,
    `Highest: ${formatValue(peak.value)}, ${buckets.fullLabel(peak.timestamp)}.`,
    buckets.name && `One point per ${buckets.name}.`,
  ]
    .filter(Boolean)
    .join(" ");

  return (
    <ChartFrame
      summary={summary}
      columns={["Time", valueName]}
      rows={points.map((point) => [buckets.fullLabel(point.timestamp), formatValue(point.value)])}
    >
      <AreaChart data={points} margin={{ top: 8, right: 8, bottom: 0, left: 0 }}>
        <CartesianGrid vertical={false} stroke="var(--color-line)" />
        <XAxis
          {...axisProps}
          dataKey="timestamp"
          ticks={buckets.ticks}
          tickFormatter={buckets.axisLabel}
          interval="equidistantPreserveStart"
          minTickGap={16}
        />
        <YAxis
          {...axisProps}
          axisLine={false}
          width="auto"
          allowDecimals={!isCount}
          tickFormatter={formatNumber}
        />
        <Tooltip
          isAnimationActive={false}
          cursor={{ stroke: "var(--color-line-strong)" }}
          content={({ active, payload }) => {
            const point: TimePoint | undefined = payload[0]?.payload;
            return point ? (
              <ChartTooltip
                active={active}
                label={buckets.fullLabel(point.timestamp)}
                value={formatValue(point.value)}
              />
            ) : null;
          }}
        />
        <Area
          dataKey="value"
          name={valueName}
          type="linear"
          stroke="var(--color-chart)"
          strokeWidth={2}
          fill="var(--color-chart)"
          fillOpacity={0.1}
          activeDot={{ r: 4, stroke: "var(--color-surface)", strokeWidth: 2 }}
          isAnimationActive={false}
        />
      </AreaChart>
    </ChartFrame>
  );
}
