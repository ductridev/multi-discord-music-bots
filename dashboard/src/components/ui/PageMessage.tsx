import type { ReactNode } from "react";

interface PageMessageProps {
  title: string;
  description: string;
  action: ReactNode;
}

/** Stands in for a whole page: not found, or stopped working. */
export function PageMessage({ title, description, action }: PageMessageProps) {
  return (
    <div className="flex flex-col items-center gap-2 px-4 py-16 text-center">
      <h1 className="text-2xl font-semibold tracking-tight text-balance text-ink">{title}</h1>
      <p className="max-w-prose text-sm text-ink-muted">{description}</p>
      <div className="mt-4">{action}</div>
    </div>
  );
}
