"use client";

import { ArrowLeft, Bookmark, BookmarkCheck, SlidersHorizontal } from "lucide-react";
import dynamic from "next/dynamic";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useMemo, useState } from "react";
import ItinerarySummary from "@/components/plan/ItinerarySummary";
import LegTimeline from "@/components/plan/LegTimeline";
import LiveImpact, { type PlanView as View } from "@/components/plan/LiveImpact";
import NoRouteFound from "@/components/plan/NoRouteFound";
import OptionList from "@/components/plan/OptionList";
import { useConditions, useConditionsAt } from "@/components/providers/ConditionsProvider";
import { useTrip } from "@/components/providers/TripProvider";
import ModeFilter, { parseModes } from "@/components/search/ModeFilter";
import { Button } from "@/components/ui/button";
import { Segmented } from "@/components/ui/segmented";
import { PREFERENCES, planJourney, planOptions, retimeItinerary, type PlanRequest, type Preference } from "@/core/planner";
import { getStop, plannableModes } from "@/core/transit/catalog";
import { departureTimeOf, formatClock, parseLocalDateTime } from "@/core/transit/time";
import { useMediaQuery } from "@/hooks/useMediaQuery";
import { isSaved, toggleSaved, useSavedTrips } from "@/lib/saved-trips";

const JourneyMap = dynamic(() => import("@/components/plan/JourneyMap"), {
  ssr: false,
  loading: () => <div className="h-56 w-full rounded-lg bg-muted md:h-full" />,
});

type RideLimit = "any" | "2" | "1";
const RIDE_LIMITS: Record<RideLimit, number | undefined> = { any: undefined, "2": 2, "1": 1 };

/** The requested departure, or the moment the page opened for "leave now". */
function useDeparture(when: string | null) {
  const [openedAt] = useState(() => new Date());
  return useMemo(() => {
    const requested = when ? parseLocalDateTime(when) : null;
    return { date: requested ?? openedAt, isNow: requested === null };
  }, [when, openedAt]);
}

export default function PlanView() {
  const router = useRouter();
  const params = useSearchParams();
  const originId = params.get("from") ?? "";
  const destinationId = params.get("to") ?? "";
  const preference = PREFERENCES.find((p) => p === params.get("pref")) ?? "fastest";
  const rideParam = params.get("rides");
  const rideLimit: RideLimit = rideParam === "1" || rideParam === "2" ? rideParam : "any";
  const modesParam = params.get("modes");
  const modes = useMemo(() => parseModes(modesParam), [modesParam]);
  const departure = useDeparture(params.get("when"));
  const { status } = useConditions();
  const compiled = useConditionsAt(departure.date);
  const [view, setView] = useState<View>("live");
  const [filtersOpen, setFiltersOpen] = useState(false);
  const wide = useMediaQuery("(min-width: 768px)");
  const saved = useSavedTrips();
  const { start } = useTrip();

  const request = useMemo<PlanRequest>(
    () => ({
      origin: originId,
      destination: destinationId,
      preference,
      depart: departureTimeOf(departure.date),
      maxRides: RIDE_LIMITS[rideLimit],
      modes: modes ?? undefined,
    }),
    [originId, destinationId, preference, rideLimit, modes, departure.date]
  );

  const baseline = useMemo(() => planJourney(request), [request]);
  const live = useMemo(() => (compiled ? planJourney({ ...request, conditions: compiled }) : null), [request, compiled]);
  const options = useMemo(() => planOptions({ ...request, conditions: compiled ?? undefined }), [request, compiled]);
  const usualToday = useMemo(
    () =>
      compiled && baseline.status === "ok"
        ? retimeItinerary(baseline.itinerary, { ...request, conditions: compiled })
        : null,
    [request, compiled, baseline]
  );

  const update = (patch: Record<string, string | null>) => {
    const next = new URLSearchParams(params.toString());
    for (const [key, value] of Object.entries(patch)) {
      if (value === null) next.delete(key);
      else next.set(key, value);
    }
    router.replace(`/plan?${next}`, { scroll: false });
  };

  const origin = getStop(originId);
  const destination = getStop(destinationId);

  const liveItinerary = live?.status === "ok" ? live.itinerary : null;
  const baselineItinerary = baseline.status === "ok" ? baseline.itinerary : null;
  const shown = view === "baseline" || !liveItinerary ? baselineItinerary : liveItinerary;
  const mapEventIds = [
    ...new Set([...(shown?.event_ids ?? []), ...(usualToday?.status === "blocked" ? usualToday.event_ids : [])]),
  ];
  const dateLabel = departure.isNow
    ? "Leaving now"
    : `Leaving ${departure.date.toLocaleDateString("en-PH", { weekday: "long", month: "short", day: "numeric" })}`;
  const filtered = rideLimit !== "any" || modes !== null;
  const savedTrip =
    origin && destination ? { fromId: origin.id, toId: destination.id, fromName: origin.name, toName: destination.name } : null;
  const isTripSaved = savedTrip !== null && isSaved(saved, savedTrip);

  return (
    <main className="mx-auto w-full max-w-5xl flex-1 px-4 pb-16 pt-4">
      <Link href="/" className="inline-flex min-h-11 items-center gap-1 text-sm text-muted-foreground hover:text-foreground">
        <ArrowLeft className="size-4" />
        Change trip
      </Link>

      <div className="md:grid md:grid-cols-[minmax(0,1fr)_minmax(0,0.9fr)] md:gap-12">
        <div>
          <h1 className="mt-1 text-2xl font-bold leading-tight">
            {origin?.name ?? "Unknown stop"}
            <span className="block font-semibold text-muted-foreground">to {destination?.name ?? "unknown stop"}</span>
          </h1>
          <p className="mt-1.5 text-sm tabular-nums text-muted-foreground">
            {dateLabel}, {formatClock(request.depart.minutes)}
          </p>

          {plannableModes().size > 0 && <div className="mt-4 flex flex-wrap gap-2">
            <Button variant="outline" size="lg" className="px-4 text-sm" aria-expanded={filtersOpen} onClick={() => setFiltersOpen((open) => !open)}>
              <SlidersHorizontal />
              Vehicles and transfers{filtered && " (on)"}
            </Button>
            {savedTrip && (
              <Button variant="outline" size="lg" className="px-4 text-sm" aria-pressed={isTripSaved} onClick={() => toggleSaved(savedTrip)}>
                {isTripSaved ? <BookmarkCheck /> : <Bookmark />}
                {isTripSaved ? "Saved" : "Save trip"}
              </Button>
            )}
          </div>}
          {filtersOpen && (
            <div className="mt-3 space-y-4 border-y py-4">
              <ModeFilter value={modes} onChange={(next) => update({ modes: next ? next.join(",") : null })} />
              <div>
                <p className="mb-2 text-sm font-semibold">Transfers</p>
                <Segmented
                  label="Transfers"
                  value={rideLimit}
                  onChange={(next) => update({ rides: next === "any" ? null : next })}
                  options={[
                    { value: "any", label: "Any" },
                    { value: "2", label: "1 at most" },
                    { value: "1", label: "None" },
                  ]}
                />
              </div>
            </div>
          )}

          {baseline.status === "same_stop" ? (
            <p className="mt-10 text-muted-foreground">You&apos;re already there, bai. Pick a different destination.</p>
          ) : baseline.status !== "ok" || !origin || !destination || !shown ? (
            <NoRouteFound
              limited={filtered}
              onReset={filtered ? () => update({ rides: null, modes: null }) : undefined}
            />
          ) : (
            <>
              <OptionList options={options} selected={preference} onSelect={(next: Preference) => update({ pref: next })} />
              <div className="mt-7">
                <ItinerarySummary itinerary={shown} origin={origin} destination={destination} />
              </div>
              {departure.isNow && (
                <Button
                  size="lg"
                  className="mt-5 w-full"
                  onClick={() => {
                    start({ itinerary: shown, origin_id: origin.id, destination_id: destination.id });
                    router.push("/trip");
                  }}
                >
                  Start trip
                </Button>
              )}
              <div className="mt-6">
                <LiveImpact
                  status={status}
                  baseline={baseline.itinerary}
                  live={live}
                  usualToday={usualToday}
                  view={view}
                  onViewChange={setView}
                />
              </div>
              {!wide && (
                <div className="mt-6">
                  <JourneyMap itinerary={shown} eventIds={mapEventIds} className="h-56" />
                </div>
              )}
              <div className="mt-6 border-t pt-4">
                <LegTimeline itinerary={shown} />
              </div>
              <p className="mt-8 max-w-prose text-xs leading-relaxed text-muted-foreground">
                Times are estimates. Waits assume half the usual time between vehicles. Changes come from verified
                reports and from ride times other commuters shared.
              </p>
            </>
          )}
        </div>

        {wide && shown && origin && destination && baseline.status === "ok" && (
          <div>
            <div className="sticky top-32 mt-12 h-[calc(100dvh-10rem)]">
              <JourneyMap itinerary={shown} eventIds={mapEventIds} className="h-full" />
            </div>
          </div>
        )}
      </div>
    </main>
  );
}
