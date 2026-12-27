"use client";

import { m } from "motion/react";
import { useId } from "react";
import { cn } from "@/lib/utils";

/** How a selection travels from one choice to the next. */
export const GLIDE = { duration: 0.18, ease: "easeOut" } as const;

/** A small set of mutually exclusive options, e.g. Fastest / Cheapest. */
export function Segmented<T extends string>({
  value,
  options,
  onChange,
  label,
  className,
}: {
  value: T;
  options: { value: T; label: React.ReactNode }[];
  onChange: (value: T) => void;
  label: string;
  className?: string;
}) {
  const thumb = useId();
  return (
    <div role="group" aria-label={label} className={cn("inline-flex rounded-lg bg-muted p-1", className)}>
      {options.map((option) => (
        <button
          key={option.value}
          type="button"
          aria-pressed={value === option.value}
          onClick={() => onChange(option.value)}
          className={cn(
            "relative min-h-10 flex-1 whitespace-nowrap rounded-md px-3.5 text-sm font-semibold transition-colors",
            value === option.value
              ? "text-foreground"
              : "text-muted-foreground hover:text-foreground"
          )}
        >
          {value === option.value && <m.span layoutId={thumb} transition={GLIDE} className="absolute inset-0 rounded-md bg-card shadow-sm dark:bg-input" />}
          <span className="relative">{option.label}</span>
        </button>
      ))}
    </div>
  );
}
