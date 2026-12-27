"use client";

import { ArrowUpDown, X } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import NoRoutesYet from "@/components/common/NoRoutesYet";
import ModeFilter from "@/components/search/ModeFilter";
import StopCombobox from "@/components/search/StopCombobox";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Segmented } from "@/components/ui/segmented";
import { plannableModes } from "@/core/transit/catalog";
import { toLocalDateTimeValue } from "@/core/transit/time";
import type { Mode, Stop } from "@/core/transit/types";
import { useRecentSearches } from "@/hooks/useRecentSearches";

/** `/plan` URL; `when` omitted means "leave now". */
export function planHref(fromId: string, toId: string, when?: string, modes?: readonly Mode[] | null): string {
  const params = new URLSearchParams({ from: fromId, to: toId });
  if (when) params.set("when", when);
  if (modes) params.set("modes", modes.join(","));
  return `/plan?${params}`;
}

export default function JourneySearchForm() {
  const router = useRouter();
  const hasRoutes = plannableModes().size > 0;
  const [origin, setOrigin] = useState<Stop | null>(null);
  const [destination, setDestination] = useState<Stop | null>(null);
  const [leaving, setLeaving] = useState<"now" | "later">("now");
  const [when, setWhen] = useState("");
  const [modes, setModes] = useState<Mode[] | null>(null);
  const { searches, addSearch, clearSearches } = useRecentSearches();

  const handleSearch = (event: React.FormEvent) => {
    event.preventDefault();
    if (!origin || !destination) return;
    addSearch({ fromId: origin.id, toId: destination.id, fromName: origin.name, toName: destination.name });
    router.push(planHref(origin.id, destination.id, leaving === "later" && when ? when : undefined, modes));
  };

  const chooseLeaving = (next: "now" | "later") => {
    setLeaving(next);
    if (next === "later" && !when) setWhen(toLocalDateTimeValue(new Date(Date.now() + 30 * 60_000)));
  };

  return (
    <form onSubmit={handleSearch}>
      <div className="relative rounded-xl border border-input bg-card focus-within:border-ring">
        {/* The line joining origin and destination, as on a route map. */}
        <span className="pointer-events-none absolute left-[19px] top-[30px] h-[calc(100%-60px)] w-0.5 bg-input" aria-hidden="true" />
        <div className="pl-3.5 pr-12">
          <StopCombobox
            onRoute
            variant="bare"
            label="From"
            placeholder="From"
            value={origin}
            onChange={setOrigin}
            leading={<span className="relative size-3 shrink-0 rounded-full border-[3px] border-foreground bg-background" aria-hidden="true" />}
          />
        </div>
        <div className="ml-10 mr-12 border-t" />
        <div className="pl-3.5 pr-12">
          <StopCombobox
            onRoute
            variant="bare"
            label="To"
            placeholder="To"
            value={destination}
            onChange={setDestination}
            leading={<span className="relative size-3 shrink-0 rounded-[3px] bg-foreground" aria-hidden="true" />}
          />
        </div>
        <button
          type="button"
          aria-label="Swap origin and destination"
          onClick={() => {
            setOrigin(destination);
            setDestination(origin);
          }}
          className="absolute right-1 top-1/2 grid size-11 -translate-y-1/2 place-items-center rounded-lg text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
        >
          <ArrowUpDown className="size-4" />
        </button>
      </div>

      <div className="mt-4 flex flex-wrap items-center gap-3">
        <Segmented
          label="Leaving"
          value={leaving}
          onChange={chooseLeaving}
          options={[
            { value: "now", label: "Leave now" },
            { value: "later", label: "Later" },
          ]}
        />
        {leaving === "later" && (
          <Input
            type="datetime-local"
            aria-label="Departure date and time"
            value={when}
            onChange={(event) => setWhen(event.target.value)}
            className="h-10 w-auto flex-1"
          />
        )}
      </div>

      <div className="mt-5">
        <ModeFilter value={modes} onChange={setModes} />
      </div>

      <Button type="submit" size="lg" disabled={!hasRoutes || !origin || !destination} className="mt-5 w-full">
        Find routes
      </Button>
      {!hasRoutes && <NoRoutesYet className="mt-3 text-sm" />}

      {searches.length > 0 && (
        <div className="mt-8">
          <div className="flex items-baseline justify-between">
            <h2 className="text-sm font-semibold">Recent</h2>
            <button type="button" onClick={clearSearches} className="text-xs text-muted-foreground hover:text-foreground">
              <X className="mr-0.5 inline size-3" />
              Clear
            </button>
          </div>
          <ul className="mt-1 divide-y">
            {searches.map((search) => (
              <li key={`${search.fromId}-${search.toId}`}>
                <button
                  type="button"
                  onClick={() => router.push(planHref(search.fromId, search.toId))}
                  className="flex min-h-11 w-full items-center gap-2 py-2 text-left text-sm hover:text-foreground"
                >
                  <span className="truncate font-medium">{search.fromName}</span>
                  <span className="text-muted-foreground">to</span>
                  <span className="truncate font-medium">{search.toName}</span>
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}
    </form>
  );
}
