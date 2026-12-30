"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { useQuery } from "@tanstack/react-query";
import { Loader2 } from "lucide-react";
import { api, ApiError } from "@/lib/api";
import { useDashboardStore } from "@/store/dashboard";
import { Sidebar } from "@/components/dashboard/Sidebar";
import { Header } from "@/components/dashboard/Header";
import { ErrorState } from "@/components/ui/ErrorState";

export default function DashboardLayout({ children }: { children: React.ReactNode }) {
  const router = useRouter();
  const user = useDashboardStore((state) => state.user);
  const setUser = useDashboardStore((state) => state.setUser);
  const sidebarOpen = useDashboardStore((state) => state.sidebarOpen);

  const { data, error, refetch, isFetching } = useQuery({
    queryKey: ["currentUser"],
    queryFn: api.getCurrentUser,
    gcTime: 0, // the next login must not see the previous user
  });
  // Only a 401 means signed out. Any other failure says nothing about the session.
  const signedOut = error instanceof ApiError && error.status === 401;

  useEffect(() => {
    if (data) setUser(data);
  }, [data, setUser]);

  useEffect(() => {
    if (!signedOut) return;
    setUser(null);
    router.replace("/login");
  }, [signedOut, setUser, router]);

  if (!user) {
    return (
      <div className="flex min-h-screen items-center justify-center p-4">
        {error && !signedOut && !isFetching ? (
          <ErrorState
            title="Could not check your login"
            message={error.message}
            onRetry={() => refetch()}
          />
        ) : (
          <div role="status">
            <Loader2 className="size-8 animate-spin text-accent" aria-hidden="true" />
            <span className="sr-only">Loading</span>
          </div>
        )}
      </div>
    );
  }

  return (
    <div className="min-h-screen">
      <Sidebar />
      <div
        className={`min-w-0 transition-[margin] duration-300 ${
          sidebarOpen ? "lg:ml-64" : "lg:ml-20"
        }`}
      >
        <Header />
        <main className="p-4 md:p-6" id="main-content" tabIndex={-1}>
          <div className="mx-auto max-w-7xl">{children}</div>
        </main>
      </div>
    </div>
  );
}
