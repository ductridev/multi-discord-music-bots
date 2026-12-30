import { cn } from "@/lib/utils";

export function Skeleton({ className }: { className?: string }) {
  return (
    <div role="status" className={cn("animate-pulse rounded-lg bg-surface-muted", className)}>
      <span className="sr-only">Loading</span>
    </div>
  );
}
