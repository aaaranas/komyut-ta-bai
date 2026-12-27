"use client";

import { CheckChip } from "@/components/ui/check-chip";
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
      <div className="mt-2 flex flex-wrap gap-1.5">
        {all.map((mode) => (
          <CheckChip key={mode} checked={chosen.includes(mode)} onChange={() => toggle(mode)}>
            {MODE_CONFIG[mode].label}
          </CheckChip>
        ))}
      </div>
    </fieldset>
  );
}
