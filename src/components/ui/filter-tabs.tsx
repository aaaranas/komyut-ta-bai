"use client";

import { m } from "motion/react";
import { useId } from "react";
import { GLIDE } from "@/components/ui/segmented";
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
  const line = useId();
  return (
    <div role="group" aria-label={label} className={cn("scrollbar-thin flex gap-5 overflow-x-auto border-b", className)}>
      {options.map((option) => (
        <button
          key={option.value}
          type="button"
          aria-pressed={value === option.value}
          onClick={() => onChange(option.value)}
          className={cn(
            "relative min-h-11 shrink-0 whitespace-nowrap text-sm focus-visible:-outline-offset-2",
            value === option.value ? "font-semibold" : "text-muted-foreground hover:text-foreground"
          )}
        >
          {option.label}
          {value === option.value && <m.span layoutId={line} transition={GLIDE} className="absolute inset-x-0 bottom-0 h-0.5 bg-foreground" />}
        </button>
      ))}
    </div>
  );
}
