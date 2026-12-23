"use client";

import { cn } from "@/lib/utils";

/** Underlined filters over a list. Scrolls sideways when they don't fit. */
export function FilterTabs<T extends string>({
  value,
  options,
  onChange,
  label,
  className,
}: {
  value: T;
  options: { value: T; label: string }[];
  onChange: (value: T) => void;
  label: string;
  className?: string;
}) {
  return (
    <div role="group" aria-label={label} className={cn("scrollbar-thin flex gap-5 overflow-x-auto border-b", className)}>
      {options.map((option) => (
        <button
          key={option.value}
          type="button"
          aria-pressed={value === option.value}
          onClick={() => onChange(option.value)}
          className={cn(
            "min-h-11 shrink-0 whitespace-nowrap border-b-2 text-sm focus-visible:-outline-offset-2",
            value === option.value ? "border-foreground font-semibold" : "border-transparent text-muted-foreground hover:text-foreground"
          )}
        >
          {option.label}
        </button>
      ))}
    </div>
  );
}
