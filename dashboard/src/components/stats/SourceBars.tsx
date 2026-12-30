import { formatNumber } from "@/lib/utils";
import type { SourceCount } from "@/types/api";
import { sourceName } from "./sources";

export function SourceBars({ sources }: { sources: SourceCount[] }) {
  const sorted = [...sources].sort((a, b) => b.count - a.count);
  const total = sorted.reduce((sum, { count }) => sum + count, 0);

  const share = (count: number) => {
    const percent = (count / total) * 100;
    return percent > 0 && percent < 1 ? "<1%" : `${Math.round(percent)}%`;
  };

  return (
    <ul className="space-y-4">
      {sorted.map(({ source, count }) => (
        <li key={source}>
          <div className="flex items-baseline justify-between gap-3 text-sm">
            <span className="min-w-0 truncate text-ink">{sourceName(source)}</span>
            <span className="shrink-0 text-ink-muted tabular-nums">
              <span className="font-medium text-ink">{share(count)}</span>, {formatNumber(count)}{" "}
              {count === 1 ? "play" : "plays"}
            </span>
          </div>
          <div aria-hidden="true" className="mt-1.5 h-2 rounded-r bg-surface-muted">
            <div
              className="h-full min-w-0.5 rounded-r bg-chart"
              style={{ width: `${(count / total) * 100}%` }}
            />
          </div>
        </li>
      ))}
    </ul>
  );
}
