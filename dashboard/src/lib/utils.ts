import { type ClassValue, clsx } from "clsx";
import { twMerge } from "tailwind-merge";

/**
 * Utility function to merge Tailwind CSS classes with proper override handling
 */
export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

type MaybeNumber = number | null | undefined;

function isUsable(value: MaybeNumber): value is number {
  return typeof value === "number" && Number.isFinite(value) && value >= 0;
}

const compactNumber = new Intl.NumberFormat("en-US", {
  notation: "compact",
  maximumFractionDigits: 1,
});

/** 950 is "950", 12345 is "12.3K", 1000000 is "1M" */
export function formatNumber(value: MaybeNumber): string {
  return isUsable(value) ? compactNumber.format(value) : "-";
}

/** 11520 is "3h 12m", 300 is "5m", 42 is "42s" */
export function formatDuration(seconds: MaybeNumber): string {
  if (!isUsable(seconds)) return "-";
  const total = Math.floor(seconds);
  const hours = Math.floor(total / 3600);
  const minutes = Math.floor((total % 3600) / 60);
  if (hours > 0) return minutes > 0 ? `${hours}h ${minutes}m` : `${hours}h`;
  return minutes > 0 ? `${minutes}m` : `${total}s`;
}

/** 705600 is "8d 4h", below one day the same as formatDuration */
export function formatUptime(seconds: MaybeNumber): string {
  if (!isUsable(seconds)) return "-";
  const days = Math.floor(seconds / 86400);
  if (days === 0) return formatDuration(seconds);
  const hours = Math.floor((seconds % 86400) / 3600);
  return hours > 0 ? `${days}d ${hours}h` : `${days}d`;
}

/** 253000 is "4:13", 3723000 is "1:02:03" */
export function formatTrackTime(ms: MaybeNumber): string {
  if (!isUsable(ms)) return "-";
  const total = Math.floor(ms / 1000);
  const hours = Math.floor(total / 3600);
  const minutes = Math.floor((total % 3600) / 60);
  const seconds = String(total % 60).padStart(2, "0");
  return hours > 0
    ? `${hours}:${String(minutes).padStart(2, "0")}:${seconds}`
    : `${minutes}:${seconds}`;
}

/** "30 Dec 2026" */
export function formatDate(iso: string | null | undefined): string {
  const time = iso ? Date.parse(iso) : NaN;
  return isUsable(time) ? new Date(time).toLocaleDateString("en-GB", { dateStyle: "medium" }) : "-";
}
