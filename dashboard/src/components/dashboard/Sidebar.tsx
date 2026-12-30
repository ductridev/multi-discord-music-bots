"use client";

import { useLayoutEffect } from "react";
import { PanelLeftClose, PanelLeftOpen } from "lucide-react";
import { useDashboardStore } from "@/store/dashboard";
import { cn } from "@/lib/utils";
import { Brand, NavLinks } from "./NavLinks";

const STORAGE_KEY = "dashboard_sidebar";

export function Sidebar() {
  const sidebarOpen = useDashboardStore((state) => state.sidebarOpen);
  const setSidebarOpen = useDashboardStore((state) => state.setSidebarOpen);

  useLayoutEffect(() => {
    setSidebarOpen(localStorage.getItem(STORAGE_KEY) !== "collapsed");
  }, [setSidebarOpen]);

  const toggle = () => {
    localStorage.setItem(STORAGE_KEY, sidebarOpen ? "collapsed" : "open");
    setSidebarOpen(!sidebarOpen);
  };

  const label = sidebarOpen ? "Collapse sidebar" : "Expand sidebar";
  const ToggleIcon = sidebarOpen ? PanelLeftClose : PanelLeftOpen;

  return (
    <>
      <a
        href="#main-content"
        className="fixed top-2 left-2 z-50 -translate-y-20 rounded-lg bg-accent px-4 py-3 text-sm font-medium text-white focus:translate-y-0"
      >
        Skip to content
      </a>

      <aside
        className={cn(
          "fixed inset-y-0 left-0 z-30 hidden flex-col overflow-hidden border-r border-line bg-surface whitespace-nowrap transition-[width] duration-300 lg:flex",
          sidebarOpen ? "w-64" : "w-20"
        )}
      >
        <div
          className={cn(
            "flex h-14 shrink-0 items-center border-b border-line px-6",
            !sidebarOpen && "justify-center"
          )}
        >
          <Brand iconOnly={!sidebarOpen} />
        </div>

        <div className="flex-1 overflow-y-auto">
          <NavLinks iconsOnly={!sidebarOpen} />
        </div>

        <div className="p-3">
          <button
            type="button"
            onClick={toggle}
            title={sidebarOpen ? undefined : label}
            className={cn(
              "flex min-h-11 w-full items-center gap-3 rounded-lg px-3 text-sm text-ink-muted transition-colors hover:bg-surface-muted hover:text-ink",
              !sidebarOpen && "justify-center"
            )}
          >
            <ToggleIcon className="size-5 shrink-0" aria-hidden="true" />
            <span className={cn(!sidebarOpen && "sr-only")}>{label}</span>
          </button>
        </div>
      </aside>
    </>
  );
}
