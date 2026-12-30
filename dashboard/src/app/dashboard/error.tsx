"use client";

import { Button } from "@/components/ui/Button";
import { PageMessage } from "@/components/ui/PageMessage";

export default function DashboardError({ reset }: { error: Error; reset: () => void }) {
  return (
    <PageMessage
      title="This page stopped working"
      description="The other pages still work. Try again, or open another page from the menu."
      action={<Button onClick={reset}>Try again</Button>}
    />
  );
}
