"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useQueryClient } from "@tanstack/react-query";
import { LogOut } from "lucide-react";
import { toast } from "sonner";
import { api } from "@/lib/api";
import { useDashboardStore } from "@/store/dashboard";
import { Avatar, avatarUrl } from "@/components/ui/Avatar";
import { Button } from "@/components/ui/Button";
import { MobileNav } from "./MobileNav";

function ConnectionState() {
  const connected = useDashboardStore((state) => state.socketConnected);

  return (
    <div role="status" className="min-w-0 text-xs text-ink-muted">
      {connected ? (
        <span className="flex items-center gap-1.5">
          <span className="size-2 shrink-0 rounded-full bg-success" aria-hidden="true" />
          Live
        </span>
      ) : (
        // Shown late, so that a normal page load does not flash a warning.
        <span className="flex animate-appear-late items-center gap-1.5">
          <span className="size-2 shrink-0 rounded-full border-2 border-warning" aria-hidden="true" />
          <span className="truncate">
            Live updates off<span className="hidden sm:inline">, lists refresh within 30 s</span>
          </span>
        </span>
      )}
    </div>
  );
}

export function Header() {
  const router = useRouter();
  const queryClient = useQueryClient();
  const user = useDashboardStore((state) => state.user);
  const setUser = useDashboardStore((state) => state.setUser);
  const [loggingOut, setLoggingOut] = useState(false);

  const handleLogout = async () => {
    setLoggingOut(true);
    try {
      await api.logout();
    } catch {
      toast.warning("Logged out here, but the server did not confirm it");
    }
    setUser(null);
    queryClient.clear();
    router.replace("/login");
  };

  return (
    <header className="sticky top-0 z-20 flex h-14 items-center gap-3 border-b border-line bg-surface px-4 md:px-6">
      <MobileNav />
      <div className="ml-auto flex min-w-0 items-center gap-2">
        <ConnectionState />
        {user && (
          <Link
            href="/dashboard/profile"
            aria-label={`Profile of ${user.username}`}
            className="flex min-h-10 min-w-10 items-center justify-center gap-2 rounded-lg px-1 text-sm text-ink transition-colors hover:bg-surface-muted sm:px-2"
          >
            <Avatar
              src={avatarUrl(user.discordId, user.avatar)}
              name={user.username}
              size={28}
            />
            <span className="hidden max-w-40 truncate sm:block">{user.username}</span>
          </Link>
        )}
        <Button variant="ghost" className="shrink-0 px-2 sm:px-3" disabled={loggingOut} onClick={handleLogout}>
          <LogOut className="size-4" aria-hidden="true" />
          <span className="sr-only sm:not-sr-only">Log out</span>
        </Button>
      </div>
    </header>
  );
}
