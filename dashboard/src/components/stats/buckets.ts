import type { TimePoint } from "@/types/api";

const HOUR = 3_600_000;

const time = new Intl.DateTimeFormat("en-GB", { hour: "2-digit", minute: "2-digit" });
const day = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short" });
const dayAndTime = new Intl.DateTimeFormat("en-GB", {
  day: "numeric",
  month: "short",
  hour: "2-digit",
  minute: "2-digit",
});
const weekday = new Intl.DateTimeFormat("en-GB", { weekday: "short", day: "numeric", month: "short" });
const month = new Intl.DateTimeFormat("en-GB", { month: "short", year: "numeric" });
const fullDay = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", year: "numeric" });

export interface Buckets {
  /** "15 minutes", "hour", "day" or "week". Null when a single point does not tell. */
  name: string | null;
  axisLabel: (timestamp: string) => string;
  fullLabel: (timestamp: string) => string;
  /** Set when the axis should only name the start of each day. */
  ticks?: string[];
}

/** Reads the bucket size from the points, so labels always match what the server sent. */
export function describeBuckets(points: TimePoint[]): Buckets {
  const at = (index: number) => Date.parse(points[index].timestamp);
  const format = (formatter: Intl.DateTimeFormat) => (timestamp: string) =>
    formatter.format(new Date(timestamp));

  if (points.length < 2) {
    return { name: null, axisLabel: format(day), fullLabel: format(fullDay) };
  }
  const step = at(1) - at(0);

  // A day is 23 hours long when the clocks change.
  if (step < 23 * HOUR) {
    const name = step < HOUR ? `${Math.round(step / 60_000)} minutes` : "hour";
    const spansDays = at(points.length - 1) - at(0) > 36 * HOUR;
    if (!spansDays) return { name, axisLabel: format(time), fullLabel: format(dayAndTime) };
    return {
      name,
      axisLabel: format(day),
      fullLabel: format(dayAndTime),
      ticks: points
        .map((point) => point.timestamp)
        .filter((timestamp) => time.format(new Date(timestamp)) === "00:00"),
    };
  }

  if (step <= 25 * HOUR) return { name: "day", axisLabel: format(day), fullLabel: format(weekday) };

  return {
    name: "week",
    axisLabel: format(month),
    fullLabel: (timestamp) => `Week of ${fullDay.format(new Date(timestamp))}`,
  };
}

/** The highest point, the first one when several are equal. */
export function peakOf(points: TimePoint[]): TimePoint {
  return points.reduce((best, point) => (point.value > best.value ? point : best));
}
