"use client";

import { useLayoutEffect, useRef, useState } from "react";
import { usePathname } from "next/navigation";
import { Menu, X } from "lucide-react";
import { cn } from "@/lib/utils";
import { Brand, NavLinks } from "./NavLinks";

const iconButton =
  "flex size-10 shrink-0 items-center justify-center rounded-lg text-ink-muted transition-colors hover:bg-surface-muted hover:text-ink";

/** Hamburger and drawer for screens below 1024px. The native dialog brings focus handling and Escape. */
export function MobileNav() {
  const pathname = usePathname();
  // The page it was opened on: any navigation, also the back button, closes it.
  const [openedOn, setOpenedOn] = useState<string | null>(null);
  const open = openedOn === pathname;
  const ref = useRef<HTMLDialogElement>(null);
  const close = () => setOpenedOn(null);

  useLayoutEffect(() => {
    const dialog = ref.current;
    if (!open || !dialog) return;
    dialog.showModal();
    return () => dialog.close();
  }, [open]);

  return (
    <>
      <button
        type="button"
        onClick={() => setOpenedOn(pathname)}
        aria-label="Open menu"
        aria-haspopup="dialog"
        aria-expanded={open}
        className={cn(iconButton, "lg:hidden")}
      >
        <Menu className="size-5" aria-hidden="true" />
      </button>

      <dialog
        ref={ref}
        aria-label="Menu"
        onClose={(event) => {
          if (!event.currentTarget.open) close();
        }}
        onClick={(event) => {
          if (event.target === event.currentTarget) close();
        }}
        className="m-0 h-dvh max-h-none w-72 max-w-[85vw] bg-surface p-0 text-ink shadow-xl transition-transform duration-200 backdrop:bg-black/50 starting:open:-translate-x-full"
      >
        <div className="h-full overflow-y-auto">
          <div className="flex h-14 items-center justify-between border-b border-line pr-2 pl-6">
            <Brand />
            <button type="button" onClick={close} aria-label="Close menu" className={iconButton}>
              <X className="size-5" aria-hidden="true" />
            </button>
          </div>
          <NavLinks onNavigate={close} />
        </div>
      </dialog>
    </>
  );
}
