"use client";

import { m } from "motion/react";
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
    <m.button
      whileTap={{ scale: 0.95 }}
      transition={{ type: "spring", stiffness: 600, damping: 22 }}
      type="button"
      aria-pressed={selected}
      disabled={disabled}
      onClick={onClick}
      className={cn(
        "inline-flex min-h-12 items-center gap-2 rounded-lg border px-4 text-base font-medium transition-colors disabled:opacity-50",
        selected ? "border-foreground bg-foreground text-background" : "border-input bg-card hover:bg-accent",
        className
      )}
    >
      {children}
    </m.button>
  );
}
