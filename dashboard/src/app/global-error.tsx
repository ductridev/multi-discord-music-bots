"use client";

import "./globals.css";
import { Button } from "@/components/ui/Button";
import { PageMessage } from "@/components/ui/PageMessage";

export default function GlobalError({ reset }: { error: Error; reset: () => void }) {
  return (
    <html lang="en">
      <body className="font-sans antialiased">
        <title>Something went wrong</title>
        <main className="flex min-h-dvh items-center justify-center">
          <PageMessage
            title="Something went wrong"
            description="The dashboard could not start. Try again, or reload the page."
            action={<Button onClick={reset}>Try again</Button>}
          />
        </main>
      </body>
    </html>
  );
}
