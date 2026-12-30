"use client";

import { Bar, BarChart, CartesianGrid, Tooltip, XAxis, YAxis } from "recharts";
import { formatDuration } from "@/lib/utils";
import { ChartFrame, ChartTooltip, axisProps } from "./ChartFrame";

export interface DurationRow {
  label: string;
  /** Longer name for the tooltip and the table. */
  name: string;
  seconds: number;
}

interface DurationBarsProps {
  rows: DurationRow[];
  /** Column name in the table, such as "Hour". */
  labelName: string;
}

export function DurationBars({ rows, labelName }: DurationBarsProps) {
  const peak = rows.reduce((best, row) => (row.seconds > best.seconds ? row : best));
  const total = rows.reduce((sum, row) => sum + row.seconds, 0);

  // Whole hours or whole minutes on the axis, not a mix of both.
  const unit = peak.seconds >= 7200 ? { seconds: 3600, suffix: "h" } : { seconds: 60, suffix: "m" };
  const data = rows.map((row) => ({ ...row, value: row.seconds / unit.seconds }));

  return (
    <ChartFrame
      summary={`${formatDuration(total)} in total. Most: ${peak.name}, ${formatDuration(peak.seconds)}.`}
      columns={[labelName, "Listening time"]}
      rows={rows.map((row) => [row.name, formatDuration(row.seconds)])}
    >
      <BarChart data={data} margin={{ top: 8, right: 0, bottom: 0, left: 0 }}>
        <CartesianGrid vertical={false} stroke="var(--color-line)" />
        <XAxis {...axisProps} dataKey="label" interval="equidistantPreserveStart" minTickGap={8} />
        <YAxis
          {...axisProps}
          axisLine={false}
          width="auto"
          allowDecimals={false}
          tickFormatter={(value: number) => `${value.toLocaleString("en-US")}${unit.suffix}`}
        />
        <Tooltip
          isAnimationActive={false}
          cursor={{ fill: "var(--color-surface-muted)" }}
          content={({ active, payload }) => {
            const row: DurationRow | undefined = payload[0]?.payload;
            return row ? (
              <ChartTooltip active={active} label={row.name} value={formatDuration(row.seconds)} />
            ) : null;
          }}
        />
        <Bar
          dataKey="value"
          name="Listening time"
          fill="var(--color-chart)"
          radius={[4, 4, 0, 0]}
          maxBarSize={24}
          isAnimationActive={false}
        />
      </BarChart>
    </ChartFrame>
  );
}
