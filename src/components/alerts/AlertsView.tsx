"use client";

import { Loader2 } from "lucide-react";
import Link from "next/link";
import { useMemo, useState } from "react";
import AnswerButtons from "@/components/alerts/AnswerButtons";
import EventRow from "@/components/alerts/EventRow";
import HazardPanel from "@/components/alerts/HazardPanel";
import WeatherPanel from "@/components/alerts/WeatherPanel";
import { useConditions } from "@/components/providers/ConditionsProvider";
import { Button } from "@/components/ui/button";
import type { PublicEvent } from "@/core/snapshot";
import { getStop } from "@/core/transit/catalog";
import { haversineKm } from "@/core/transit/geo";
import { formatAge, minutesBetween } from "@/core/transit/time";
import { useMyTripEvents } from "@/hooks/useMyTripEvents";
import { useNow } from "@/hooks/useNow";
import { currentLocation, type Fix } from "@/lib/location";
import { cn } from "@/lib/utils";

const NEAR_KM = 3;
const FILTERS = { all: "All", near: "Near me", mine: "On my routes", official: "Official" } as const;
type Filter = keyof typeof FILTERS;

const EMPTY: Record<Filter, string> = {
  all: "Nothing verified right now. That means no confirmed reports, not that every road is clear.",
  near: `Nothing verified within ${NEAR_KM} km of you.`,
  mine: "Nothing on your active or saved trips. Save a trip from its plan to watch it here.",
  official: "No active official records.",
};

export default function AlertsView() {
  const { snapshot, status, refresh } = useConditions();
  const now = useNow();
  const myTrips = useMyTripEvents();
  const [filter, setFilter] = useState<Filter>("all");
  const [here, setHere] = useState<Fix | null>(null);
  const [locating, setLocating] = useState<"idle" | "busy" | "failed">("idle");
  const [refreshing, setRefreshing] = useState(false);

  const shows = useMemo(() => {
    const mine = new Set(myTrips.flatMap((trip) => trip.events.map((event) => event.id)));
    return (event: PublicEvent) => {
      if (filter === "mine") return mine.has(event.id);
      if (filter === "official") return event.official !== null;
      if (filter === "near") {
        const stop = getStop(event.stop_id);
        return Boolean(here && stop && haversineKm(here, stop) <= NEAR_KM);
      }
      return true;
    };
  }, [filter, here, myTrips]);

  const events = (snapshot?.events ?? []).filter(shows).sort((a, b) => b.confidence - a.confidence);
  const pending = (snapshot?.pending ?? []).filter(shows);

  // A one-time look, only because the rider tapped "Near me"; nothing is sent.
  const choose = async (next: Filter) => {
    setFilter(next);
    if (next !== "near" || here) return;
    setLocating("busy");
    const fix = await currentLocation();
    setHere(fix);
    setLocating(fix ? "idle" : "failed");
  };

  return (
    <main className="mx-auto w-full max-w-2xl flex-1 px-4 pb-16 pt-8">
      <div className="flex items-start justify-between gap-4">
        <h1 className="text-[2rem] font-extrabold leading-tight tracking-[-0.025em]">Alerts</h1>
        <Button asChild>
          <Link href="/report">Report</Link>
        </Button>
      </div>
      {snapshot && (
        <p className="mt-1 text-sm text-muted-foreground">
          Updated {formatAge(minutesBetween(snapshot.generated_at, now))}.{" "}
          <button
            type="button"
            disabled={refreshing}
            onClick={() => {
              setRefreshing(true);
              void refresh().finally(() => setRefreshing(false));
            }}
            className="min-h-8 font-medium text-foreground underline underline-offset-4 disabled:opacity-60"
          >
            {refreshing ? "Refreshing" : "Refresh"}
          </button>
        </p>
      )}
      {snapshot?.storage === "temporary" && (
        <p className="mt-4 border-l-[3px] border-warn pl-3 text-sm">
          Reports on this server are kept in temporary storage and may reset when it restarts.
        </p>
      )}

      <div role="group" aria-label="Show" className="mt-5 grid grid-cols-2 gap-2 sm:grid-cols-4">
        {(Object.keys(FILTERS) as Filter[]).map((key) => (
          <button
            key={key}
            type="button"
            aria-pressed={filter === key}
            onClick={() => void choose(key)}
            className={cn(
              "min-h-11 rounded-lg border px-3 text-sm font-medium",
              filter === key ? "border-foreground bg-foreground text-background" : "border-input hover:bg-accent"
            )}
          >
            {FILTERS[key]}
          </button>
        ))}
      </div>

      {!snapshot ? (
        <p className="mt-8 text-muted-foreground">
          {status === "loading" ? "Checking conditions…" : "Alerts can't be loaded right now. Check your connection and try again."}
        </p>
      ) : filter === "near" && locating !== "idle" ? (
        <p className="mt-8 flex items-center gap-2 text-muted-foreground">
          {locating === "busy" ? (
            <>
              <Loader2 className="size-4 animate-spin" /> Finding where you are…
            </>
          ) : (
            "Your location isn't available. Allow location for this site, or use another filter."
          )}
        </p>
      ) : (
        <>
          <section className="mt-7" aria-labelledby="verified">
            <h2 id="verified" className="text-base font-bold">
              Verified ({events.length})
            </h2>
            <p className="text-sm text-muted-foreground">These change routes right now.</p>
            {events.length === 0 ? (
              <p className="mt-3 max-w-prose rounded-xl bg-muted px-4 py-3.5 text-sm">{EMPTY[filter]}</p>
            ) : (
              <ul className="mt-2 divide-y border-y">
                {events.map((event) => (
                  <li key={event.id}>
                    <EventRow event={event} />
                  </li>
                ))}
              </ul>
            )}
          </section>

          {pending.length > 0 && (
            <section className="mt-9" aria-labelledby="pending">
              <h2 id="pending" className="text-base font-bold">
                Pending ({pending.length})
              </h2>
              <p className="text-sm text-muted-foreground">Reported but not confirmed. Routes don&apos;t change. Can you see any of these?</p>
              <ul className="mt-2 space-y-3">
                {pending.map((event) => (
                  <li key={event.id} className="rounded-xl border border-dashed border-muted-foreground px-4 pb-4">
                    <EventRow event={event} variant="brief" />
                    <AnswerButtons event={event} />
                  </li>
                ))}
              </ul>
            </section>
          )}

          {(filter === "all" || filter === "official") && <HazardPanel hazards={snapshot.hazards} />}
          {filter === "all" && <WeatherPanel weather={snapshot.weather ?? null} />}
        </>
      )}
    </main>
  );
}
