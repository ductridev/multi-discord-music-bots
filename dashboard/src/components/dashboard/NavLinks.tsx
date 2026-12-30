"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { BarChart3, Bot, LayoutDashboard, Music2 } from "lucide-react";
import { cn } from "@/lib/utils";

const navigation = [
  { name: "Dashboard", href: "/dashboard", icon: LayoutDashboard },
  { name: "Bots", href: "/dashboard/bots", icon: Bot },
  { name: "Players", href: "/dashboard/players", icon: Music2 },
  { name: "Statistics", href: "/dashboard/stats", icon: BarChart3 },
];

interface NavLinksProps {
  iconsOnly?: boolean;
  onNavigate?: () => void;
}

export function NavLinks({ iconsOnly = false, onNavigate }: NavLinksProps) {
  const pathname = usePathname();

  return (
    <nav aria-label="Main" className="space-y-1 p-3">
      {navigation.map(({ name, href, icon: Icon }) => {
        const isActive =
          pathname === href || (href !== "/dashboard" && pathname.startsWith(`${href}/`));

        return (
          <Link
            key={href}
            href={href}
            onClick={onNavigate}
            title={iconsOnly ? name : undefined}
            aria-current={isActive ? "page" : undefined}
            className={cn(
              "flex min-h-11 items-center gap-3 rounded-lg px-3 text-sm transition-colors",
              iconsOnly && "justify-center",
              isActive
                ? "bg-accent-soft font-medium text-accent-hover"
                : "text-ink-muted hover:bg-surface-muted hover:text-ink"
            )}
          >
            <Icon className="size-5 shrink-0" aria-hidden="true" />
            <span className={cn(iconsOnly && "sr-only")}>{name}</span>
          </Link>
        );
      })}
    </nav>
  );
}

export function Brand({ iconOnly = false }: { iconOnly?: boolean }) {
  return (
    <span className="flex items-center gap-2 font-semibold text-ink">
      <Music2 className="size-5 shrink-0" aria-hidden="true" />
      <span className={cn(iconOnly && "sr-only")}>BuNgo</span>
    </span>
  );
}
