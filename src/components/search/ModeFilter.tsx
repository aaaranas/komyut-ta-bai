"use client";

import { plannableModes } from "@/core/transit/catalog";
import { MODES, type Mode } from "@/core/transit/types";
import { MODE_CONFIG, MODE_ORDER } from "@/lib/presentation";
import { cn } from "@/lib/utils";

/** `modes` in a plan link; every mode when absent. */
export function parseModes(value: string | null): Mode[] | null {
  if (!value) return null;
  const modes = MODES.filter((mode) => value.split(",").includes(mode));
  return modes.length > 0 ? modes : null;
}

/** Which vehicles to use. `null` means all of them. */
export default function ModeFilter({ value, onChange }: { value: Mode[] | null; onChange: (modes: Mode[] | null) => void }) {
  const available = plannableModes();
  const all = MODE_ORDER.filter((mode) => available.has(mode));
  const chosen = value ?? all;

  const toggle = (mode: Mode) => {
    const next = chosen.includes(mode) ? chosen.filter((m) => m !== mode) : [...chosen, mode];
    if (next.length > 0) onChange(next.length === all.length ? null : next);
  };

  return (
    <fieldset>
      <legend className="text-sm font-semibold">Vehicles</legend>
      <div className="mt-2 flex flex-wrap gap-2">
        {all.map((mode) => {
          const on = chosen.includes(mode);
          const { Icon, label } = MODE_CONFIG[mode];
          return (
            <button
              key={mode}
              type="button"
              aria-pressed={on}
              onClick={() => toggle(mode)}
              className={cn(
                "inline-flex min-h-11 items-center gap-2 rounded-lg border px-3 text-sm font-medium",
                on ? "border-foreground bg-foreground text-background" : "border-dashed border-muted-foreground text-muted-foreground"
              )}
            >
              <Icon className="size-4" />
              {label}
            </button>
          );
        })}
      </div>
      {!available.has("cbrt") && (
        <p className="mt-2 text-xs text-muted-foreground">Cebu BRT isn&apos;t included yet. Its route data are still being collected.</p>
      )}
      {!available.has("ferry") && (
        <p className="mt-1 text-xs text-muted-foreground">Ferries leave Metro Cebu, so they are listed under Routes only.</p>
      )}
    </fieldset>
  );
}
