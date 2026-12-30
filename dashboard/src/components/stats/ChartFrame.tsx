"use client";

import type { ReactElement } from "react";
import { ResponsiveContainer } from "recharts";

const HEIGHT = 224;

export const axisProps = {
  tick: { fill: "var(--color-ink-muted)", fontSize: 12 },
  tickLine: false,
  axisLine: { stroke: "var(--color-line)" },
};

interface ChartTooltipProps {
  active: boolean;
  label: string;
  value: string;
}

export function ChartTooltip({ active, label, value }: ChartTooltipProps) {
  if (!active) return null;
  return (
    <div className="rounded-lg border border-line bg-surface px-3 py-2 shadow-md">
      <p className="text-sm font-semibold text-ink">{value}</p>
      <p className="text-xs text-ink-muted">{label}</p>
    </div>
  );
}

interface ChartFrameProps {
  /** Says in one or two sentences what the chart shows. */
  summary: string;
  columns: [string, string];
  rows: [label: string, value: string][];
  children: ReactElement;
}

/** A chart with its text version: a summary for everyone and all values as a table. */
export function ChartFrame({ summary, columns, rows, children }: ChartFrameProps) {
  return (
    <figure>
      <figcaption className="mb-4 text-sm text-ink-muted">{summary}</figcaption>
      <ResponsiveContainer
        width="100%"
        height={HEIGHT}
        initialDimension={{ width: 320, height: HEIGHT }}
      >
        {children}
      </ResponsiveContainer>
      <details className="mt-2 text-sm">
        <summary className="w-fit rounded-lg py-2.5 pr-3 text-ink-muted hover:text-ink">
          Show as table
        </summary>
        <div
          className="max-h-72 overflow-y-auto rounded-lg border border-line"
          role="region"
          aria-label={`${columns[1]} by ${columns[0].toLowerCase()}`}
          tabIndex={0}
        >
          <table className="w-full">
            <thead className="sticky top-0 bg-surface-muted text-left text-ink-muted">
              <tr>
                <th scope="col" className="px-3 py-2 font-medium">
                  {columns[0]}
                </th>
                <th scope="col" className="px-3 py-2 text-right font-medium">
                  {columns[1]}
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {rows.map(([label, value], index) => (
                <tr key={index}>
                  <th scope="row" className="px-3 py-1.5 text-left font-normal">
                    {label}
                  </th>
                  <td className="px-3 py-1.5 text-right tabular-nums">{value}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </details>
    </figure>
  );
}
