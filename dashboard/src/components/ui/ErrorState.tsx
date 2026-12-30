import { CircleAlert } from "lucide-react";
import { Button } from "./Button";

interface ErrorStateProps {
  title?: string;
  message?: string;
  onRetry?: () => void;
}

export function ErrorState({
  title = "Could not load this",
  message = "The bot API did not answer as expected. Try again in a moment.",
  onRetry,
}: ErrorStateProps) {
  return (
    <div role="alert" className="flex flex-col items-center gap-2 px-4 py-8 text-center">
      <CircleAlert className="size-6 text-danger" aria-hidden="true" />
      <p className="font-medium text-ink">{title}</p>
      <p className="max-w-prose text-sm break-words text-ink-muted">{message}</p>
      {onRetry && (
        <Button variant="secondary" className="mt-2" onClick={onRetry}>
          Try again
        </Button>
      )}
    </div>
  );
}
