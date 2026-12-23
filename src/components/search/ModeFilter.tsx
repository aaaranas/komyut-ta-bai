"use client";

import { plannableModes } from "@/core/transit/catalog";
import { MODES, type Mode } from "@/core/transit/types";
import { MODE_CONFIG, MODE_ORDER } from "@/lib/presentation";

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

  if (all.length < 2) return null;
  return (
    <fieldset>
      <legend className="text-sm font-semibold">Vehicles</legend>
      <div className="mt-1 grid grid-cols-2 gap-x-4">
        {all.map((mode) => (
          <label key={mode} className="flex min-h-11 cursor-pointer items-center gap-2.5 text-sm">
            <input
              type="checkbox"
              checked={chosen.includes(mode)}
              onChange={() => toggle(mode)}
              className="size-5 shrink-0 accent-[var(--foreground)]"
            />
            {MODE_CONFIG[mode].label}
          </label>
        ))}
      </div>
    </fieldset>
  );
}
