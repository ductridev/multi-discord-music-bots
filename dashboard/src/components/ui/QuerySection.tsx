"use client";

import { useId, type ReactNode } from "react";
import type { UseQueryResult } from "@tanstack/react-query";
import { cn } from "@/lib/utils";
import { Button } from "./Button";
import { ErrorState } from "./ErrorState";
import { Skeleton } from "./Skeleton";

type RefreshState = Pick<UseQueryResult, "isError" | "refetch">;

/** Old data stays on screen after a failed refresh, but the reader must know that it is old. */
export function StaleNotice({ query }: { query: RefreshState }) {
  if (!query.isError) return null;
  return (
    <div
      role="status"
      className="flex flex-wrap items-center justify-between gap-x-4 rounded-lg bg-warning-soft px-3 text-sm text-warning"
    >
      <span className="py-2">Could not refresh. This is older data.</span>
      <Button variant="ghost" size="sm" className="text-warning" onClick={() => query.refetch()}>
        Try again
      </Button>
    </div>
  );
}

interface QuerySectionProps<T> {
  title: string;
  description?: string;
  action?: ReactNode;
  query: UseQueryResult<T>;
  isEmpty: (data: T) => boolean;
  empty: ReactNode;
  /** Height of the loading block, close to the height of the loaded content. */
  skeletonClassName?: string;
  className?: string;
  children: (data: T) => ReactNode;
}

/** A titled panel that handles loading, error, empty and stale data for one query. */
export function QuerySection<T>({
  title,
  description,
  action,
  query,
  isEmpty,
  empty,
  skeletonClassName = "h-64",
  className,
  children,
}: QuerySectionProps<T>) {
  const titleId = useId();
  const { data, error, isError, isPlaceholderData, refetch } = query;

  let content: ReactNode;
  if (data !== undefined) {
    content = (
      <>
        <StaleNotice query={query} />
        {isEmpty(data) ? empty : children(data)}
      </>
    );
  } else if (isError) {
    content = <ErrorState message={error.message} onRetry={() => refetch()} />;
  } else {
    content = <Skeleton className={skeletonClassName} />;
  }

  return (
    <section
      aria-labelledby={titleId}
      aria-busy={isPlaceholderData}
      className={cn("min-w-0 rounded-xl border border-line bg-surface p-4 sm:p-5", className)}
    >
      <div className="flex items-start justify-between gap-4">
        <div className="min-w-0">
          <h2 id={titleId} className="font-semibold text-ink">
            {title}
          </h2>
          {description && <p className="mt-0.5 text-sm text-ink-muted">{description}</p>}
        </div>
        {action}
      </div>
      <div className={cn("mt-3 space-y-3 transition-opacity", isPlaceholderData && "opacity-50")}>{content}</div>
    </section>
  );
}
