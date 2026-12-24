"use client";

import { m } from "motion/react";
import { useId } from "react";
import { cn } from "@/lib/utils";

/** How a selection travels from one choice to the next. */
export const GLIDE = { type: "spring", stiffness: 520, damping: 38 } as const;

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
    <div role="group" aria-label={label} className={cn("inline-flex rounded-lg border-[1.5px] border-input bg-card p-0.5", className)}>
      {options.map((option) => (
        <button
          key={option.value}
          type="button"
          aria-pressed={value === option.value}
          onClick={() => onChange(option.value)}
          className={cn(
            "relative min-h-11 flex-1 whitespace-nowrap rounded-md px-3.5 text-sm font-semibold transition-colors",
            value === option.value
              ? "text-background"
              : "hover:bg-accent"
          )}
        >
          {value === option.value && <m.span layoutId={thumb} transition={GLIDE} className="absolute inset-0 rounded-md bg-foreground" />}
          <span className="relative">{option.label}</span>
        </button>
      ))}
    </div>
  );
}
