"use client";

import RoutePlate from "@/components/common/RoutePlate";
import type { PlanOption, Preference } from "@/core/planner";
import { formatPeso } from "@/core/transit/fare";
import { formatDuration } from "@/core/transit/time";
import { cn } from "@/lib/utils";

const LABEL: Record<Preference, string> = {
  fastest: "Fastest",
  fewest_transfers: "Fewest transfers",
  cheapest: "Lowest fare",
};

/** The ranked trips; one trip can win more than one ranking. */
export default function OptionList({
  options,
  selected,
  onSelect,
}: {
  options: PlanOption[];
  selected: Preference;
  onSelect: (preference: Preference) => void;
}) {
  if (options.length === 0) return null;
  return (
    <section className="mt-6" aria-label="Route options">
      <ul className="divide-y overflow-hidden rounded-lg border border-input">
        {options.map(({ itinerary, best_for }) => {
          const on = best_for.includes(selected);
          const transfers = Math.max(itinerary.rides - 1, 0);
          return (
            <li key={best_for.join()}>
              <button
                type="button"
                aria-pressed={on}
                onClick={() => onSelect(best_for[0])}
                className={cn("w-full border-l-4 px-3.5 py-3 text-left focus-visible:-outline-offset-2", on ? "border-l-foreground" : "border-l-transparent hover:bg-accent")}
              >
                <span className="flex items-baseline justify-between gap-3">
                  <span className="text-sm font-semibold">{best_for.map((p) => LABEL[p]).join(", ")}</span>
                  <span className="whitespace-nowrap text-lg font-bold tabular-nums">{formatDuration(itinerary.total_mins)}</span>
                </span>
                <span className="mt-1.5 flex items-center justify-between gap-3">
                  <span className="flex flex-wrap items-center gap-1">
                    {itinerary.legs.map((leg, index) =>
                      leg.kind === "ride" ? <RoutePlate key={index} route={leg.route} size="sm" /> : null
                    )}
                  </span>
                  <span className="whitespace-nowrap text-sm tabular-nums text-muted-foreground">
                    {formatPeso(itinerary.fare)}, {transfers === 0 ? "no transfer" : `${transfers} transfer${transfers === 1 ? "" : "s"}`}
                  </span>
                </span>
              </button>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
