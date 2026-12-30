"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { CircleAlert, Loader2 } from "lucide-react";
import { api } from "@/lib/api";
import { takeLogin } from "@/lib/discordLogin";
import { useDashboardStore } from "@/store/dashboard";
import { buttonClass } from "@/components/ui/Button";

function readCode(storedState: string | null) {
  const params = new URLSearchParams(window.location.search);

  if (params.has("error")) {
    throw new Error(
      params.get("error") === "access_denied"
        ? "You did not allow access to your Discord account."
        : "Discord could not complete the sign in."
    );
  }

  // Validate OAuth state for CSRF protection
  const state = params.get("state");
  if (!state || state !== storedState) {
    throw new Error("This sign in link is not valid any more.");
  }

  const code = params.get("code");
  if (!code) throw new Error("Discord did not send an authorization code.");

  return code;
}

export default function AuthCallbackPage() {
  const router = useRouter();
  const setUser = useDashboardStore((state) => state.setUser);
  const started = useRef(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    // The code and the state work only once, and strict mode runs effects twice.
    if (started.current) return;
    started.current = true;

    const { state, wrappedPath } = takeLogin();
    const signIn = async () => {
      const code = readCode(state);
      if (wrappedPath) {
        await api.loginWrapped(code);
        // A full load, because that page has its own Content-Security-Policy.
        window.location.replace(wrappedPath);
        return;
      }
      setUser(await api.login(code));
      router.replace("/dashboard");
    };
    signIn().catch((reason: Error) => {
      if (wrappedPath) window.location.replace(`${wrappedPath}&error=login`);
      else setError(reason.message);
    });
  }, [router, setUser]);

  return (
    <main className="flex min-h-screen items-center justify-center p-4">
      {error ? (
        <div className="w-full max-w-sm rounded-xl border border-line bg-surface p-6 sm:p-8">
          <CircleAlert className="size-8 text-danger" aria-hidden="true" />
          <h1 className="mt-4 text-2xl font-semibold tracking-tight text-ink">Sign in failed</h1>
          <p role="alert" className="mt-1 text-sm break-words text-ink-muted">
            {error}
          </p>
          <Link href="/login" className={buttonClass() + " mt-6 w-full"}>
            Back to sign in
          </Link>
        </div>
      ) : (
        <div role="status" className="flex flex-col items-center gap-3 text-sm text-ink-muted">
          <Loader2 className="size-8 animate-spin text-accent" aria-hidden="true" />
          Signing you in
        </div>
      )}
    </main>
  );
}
