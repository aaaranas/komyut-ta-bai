"use client";

import { m } from "motion/react";
import { GLIDE } from "@/components/ui/segmented";
import { BASEMAPS } from "@/lib/basemaps";
import { cn } from "@/lib/utils";

/** Overlay control to switch the basemap. */
export default function BasemapSwitcher({
  value,
  onChange,
  options = BASEMAPS,
}: {
  value: string;
  onChange: (id: string) => void;
  options?: { id: string; label: string }[];
}) {
  return (
    <div role="group" aria-label="Basemap" className="absolute left-2 top-2 z-10 flex rounded-lg border-[1.5px] border-foreground bg-card p-0.5">
      {options.map((basemap) => (
        <button
          key={basemap.id}
          type="button"
          onClick={() => onChange(basemap.id)}
          aria-pressed={value === basemap.id}
          className={cn(
            "relative rounded-md min-h-9 px-2.5 text-xs font-medium transition-colors",
            value === basemap.id ? "text-background" : "text-muted-foreground hover:text-foreground"
          )}
        >
          {value === basemap.id && <m.span layoutId="basemap" transition={GLIDE} className="absolute inset-0 rounded-md bg-foreground" />}
          <span className="relative">{basemap.label}</span>
        </button>
      ))}
    </div>
  );
}
