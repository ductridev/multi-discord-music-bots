"use client";

import { Suspense, useEffect } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { useQuery } from "@tanstack/react-query";
import { Loader2, Music2 } from "lucide-react";
import { api, ApiError } from "@/lib/api";
import { canSignIn, startDiscordLogin } from "@/lib/discordLogin";
import { Button } from "@/components/ui/Button";

function Spinner() {
  return (
    <div role="status">
      <Loader2 className="size-8 animate-spin text-accent" aria-hidden="true" />
      <span className="sr-only">Loading</span>
    </div>
  );
}

function LoginContent() {
  const router = useRouter();
  const sessionExpired = useSearchParams().get("error") === "session_expired";

  // After a refused request the user must press the button. Forwarding again could loop.
  const { data: user, error, isLoading } = useQuery({
    queryKey: ["currentUser"],
    queryFn: api.getCurrentUser,
    gcTime: 0,
    enabled: !sessionExpired,
  });

  useEffect(() => {
    if (user) router.replace("/dashboard");
  }, [user, router]);

  if (isLoading || user) return <Spinner />;

  let notice: string | undefined;
  if (!canSignIn) {
    notice =
      "The dashboard was built without NEXT_PUBLIC_DISCORD_CLIENT_ID or NEXT_PUBLIC_DASHBOARD_URL, so sign in cannot work.";
  } else if (sessionExpired) {
    notice = "Your session ended. Please sign in again.";
  } else if (error && !(error instanceof ApiError && error.status === 401)) {
    notice = `${error.message}. Sign in may fail until it is back.`;
  }

  return (
    <div className="w-full max-w-sm rounded-xl border border-line bg-surface p-6 sm:p-8">
      <Music2 className="size-8 text-accent" aria-hidden="true" />
      <h1 className="mt-4 text-2xl font-semibold tracking-tight text-ink">BuNgo Dashboard</h1>
      <p className="mt-1 text-sm text-ink-muted">
        Manage your Discord music bots. Only bot owners can sign in.
      </p>
      {notice && (
        <p role="alert" className="mt-4 rounded-lg bg-warning-soft px-3 py-2 text-sm text-warning">
          {notice}
        </p>
      )}
      <Button className="mt-6 w-full" disabled={!canSignIn} onClick={() => startDiscordLogin()}>
        Sign in with Discord
      </Button>
    </div>
  );
}

export default function LoginPage() {
  return (
    <main className="flex min-h-screen items-center justify-center p-4">
      <Suspense fallback={<Spinner />}>
        <LoginContent />
      </Suspense>
    </main>
  );
}
