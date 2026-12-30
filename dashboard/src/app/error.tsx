"use client";

import { Button } from "@/components/ui/Button";
import { PageMessage } from "@/components/ui/PageMessage";

export default function AppError({ reset }: { error: Error; reset: () => void }) {
  return (
    <main className="flex min-h-dvh items-center justify-center">
      <PageMessage
        title="Something went wrong"
        description="The page could not be shown. Try again, or reload the page."
        action={<Button onClick={reset}>Try again</Button>}
      />
    </main>
  );
}
