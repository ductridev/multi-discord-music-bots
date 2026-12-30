import Link from "next/link";
import { buttonClass } from "@/components/ui/Button";
import { PageMessage } from "@/components/ui/PageMessage";

export default function NotFound() {
  return (
    <main className="flex min-h-dvh items-center justify-center">
      <PageMessage
        title="Page not found"
        description="This address does not exist, or the page was removed."
        action={
          <Link href="/dashboard" className={buttonClass()}>
            Go to the dashboard
          </Link>
        }
      />
    </main>
  );
}
