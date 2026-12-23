"use client";

import { cn } from "@/lib/utils";

/** A large pressable option; the chosen one is filled. */
export function Choice({
  selected,
  onClick,
  children,
  className,
  disabled = false,
}: {
  selected: boolean;
  onClick: () => void;
  children: React.ReactNode;
  className?: string;
  disabled?: boolean;
}) {
  return (
    <button
      type="button"
      aria-pressed={selected}
      disabled={disabled}
      onClick={onClick}
      className={cn(
        "inline-flex min-h-12 items-center gap-2 rounded-lg border px-4 text-base font-medium transition-colors disabled:opacity-50",
        selected ? "border-foreground bg-foreground text-background" : "border-input hover:bg-accent",
        className
      )}
    >
      {children}
    </button>
  );
}
