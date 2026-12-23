"use client";

import { cn } from "@/lib/utils";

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
  return (
    <div role="group" aria-label={label} className={cn("inline-flex divide-x divide-input overflow-hidden rounded-lg border border-input", className)}>
      {options.map((option) => (
        <button
          key={option.value}
          type="button"
          aria-pressed={value === option.value}
          onClick={() => onChange(option.value)}
          className={cn(
            "min-h-11 flex-1 whitespace-nowrap px-3.5 focus-visible:-outline-offset-2 text-sm font-medium transition-colors",
            value === option.value
              ? "bg-foreground text-background"
              : "hover:bg-accent"
          )}
        >
          {option.label}
        </button>
      ))}
    </div>
  );
}
