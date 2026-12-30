import type { ComponentProps } from "react";
import { cn } from "@/lib/utils";

const variants = {
  primary: "bg-accent text-white hover:bg-accent-hover",
  secondary: "border border-line-strong bg-surface text-ink hover:bg-surface-muted",
  danger: "bg-danger text-white hover:bg-danger-hover",
  ghost: "text-ink-muted hover:bg-surface-muted hover:text-ink",
};

const sizes = {
  sm: "min-h-10 px-3 lg:min-h-9",
  md: "min-h-10 px-4",
};

interface ButtonStyle {
  variant?: keyof typeof variants;
  size?: keyof typeof sizes;
}

/** Same look for a link: <Link className={buttonClass({ variant: "primary" })}> */
export function buttonClass({ variant = "primary", size = "md" }: ButtonStyle = {}) {
  return cn(
    "inline-flex items-center justify-center gap-2 rounded-lg text-sm font-medium transition-colors",
    "disabled:cursor-not-allowed disabled:opacity-50",
    variants[variant],
    sizes[size]
  );
}

export function Button({
  variant,
  size,
  className,
  type = "button",
  ...props
}: ComponentProps<"button"> & ButtonStyle) {
  return <button type={type} className={cn(buttonClass({ variant, size }), className)} {...props} />;
}
