"use client";

import dynamic from "next/dynamic";
import Link from "next/link";
import { useMemo, useState } from "react";
import type { LiveMarker, MapLine, MapStop } from "@/components/map/LiveMapCanvas";
import { CheckChip } from "@/components/ui/check-chip";
import { useTrip } from "@/components/providers/TripProvider";
import { useConditions } from "@/components/providers/ConditionsProvider";
import { allRoutes, getRoute, getRouteGeometry, getStop, orderedStopsOf, routesAt, scopeOf, scopedStops, stopInScope } from "@/core/transit/catalog";
import { allows } from "@/core/sensing/consent";
import type { Mode } from "@/core/transit/types";
import { formatAge, minutesBetween } from "@/core/transit/time";
import { useOwnLocation } from "@/hooks/useOwnLocation";
import { useConsent } from "@/lib/consent";
import { CATEGORY_CONFIG, MODE_CONFIG, MODE_ORDER, eventHeadline, routeCode, routeTitle } from "@/lib/presentation";

const LiveMapCanvas = dynamic(() => import("@/components/map/LiveMapCanvas"), {
  ssr: false,
  loading: () => <div className="grid h-full place-items-center bg-muted text-sm text-muted-foreground">Loading map…</div>,
});

/**
 * Every mode's lines, verified and pending events, and rides people chose to share.
 * `embedded` shows the map alone, inside a page that scrolls.
 */
export default function LiveMap({ embedded = false }: { embedded?: boolean }) {
  const { snapshot, status } = useConditions();
  const [hidden, setHidden] = useState<Mode[]>([]);
  const [traffic, setTraffic] = useState(false);
  const own = useOwnLocation();
  const { ridingRouteId, locationState } = useTrip();
  const sharing = allows(useConsent(), "ride_sharing") && ridingRouteId !== null && locationState === "on";

  const lines = useMemo<MapLine[]>(
    () =>
      allRoutes()
        .filter((route) => scopeOf(route) !== "out" && route.mode !== "ferry")
        .map((route) => {
          const traced = getRouteGeometry(route.id);
          const stops = orderedStopsOf(route).filter((stop) => stopInScope(stop.id));
          return {
            id: route.id,
            mode: route.mode,
            color: MODE_CONFIG[route.mode].hex,
            traced: Boolean(traced),
            both_ways: route.direction === "both_ways",
            coordinates: traced ?? stops.map((stop): [number, number] => [stop.lng, stop.lat]),
          };
        })
        .filter((line) => line.coordinates.length > 1),
    []
  );
  // Only stops a vehicle on the map calls at. The rest of the dataset waits for a route.
  const stops = useMemo<MapStop[]>(() => {
    const drawn = new Set(lines.map((line) => line.id));
    return scopedStops().flatMap(({ id, lng, lat, name }) => {
      const modes = routesAt(id).filter((route) => drawn.has(route.id)).map((route) => route.mode);
      return modes.length > 0 ? [{ lng, lat, name, modes }] : [];
    });
  }, [lines]);
  const modes = MODE_ORDER.filter((mode) => lines.some((line) => line.mode === mode));

  const markers = useMemo<LiveMarker[]>(() => {
    if (!snapshot) return [];
    const at = new Date(snapshot.as_of);
    return [
      ...[...snapshot.events, ...snapshot.pending].flatMap((event): LiveMarker[] => {
        const stop = getStop(event.stop_id);
        if (!stop) return [];
        return [
          {
            id: event.id,
            kind: event.status === "pending" ? "pending" : "verified",
            lng: stop.lng,
            lat: stop.lat,
            color: CATEGORY_CONFIG[event.category].hex,
            title: eventHeadline(event.category, event.details),
            text: `${stop.name}. ${event.status === "pending" ? "Pending, not confirmed" : "Verified"}${event.official ? `, official${event.official.connection === "manual" ? " (manual)" : ""}` : ""}`,
            href: `/alerts/${encodeURIComponent(event.id)}`,
          },
        ];
      }),
      ...snapshot.shared_rides.flatMap((ride): LiveMarker[] => {
        const stop = getStop(ride.stop_id);
        const route = getRoute(ride.route_id);
        if (!stop || !route || hidden.includes(route.mode)) return [];
        return [
          {
            id: ride.id,
            kind: "vehicle",
            lng: stop.lng,
            lat: stop.lat,
            color: MODE_CONFIG[route.mode].hex,
            label: routeCode(route),
            title: `${routeCode(route)} ${routeTitle(route)}`,
            text: `Near ${stop.name}, shared by a rider ${formatAge(minutesBetween(ride.updated_at, at))}`,
          },
        ];
      }),
    ];
  }, [snapshot, hidden]);

  return (
    <div className="flex flex-1 flex-col">
      <div className="relative min-h-[26rem] flex-1 overflow-hidden rounded-xl border">
        <div className="absolute inset-0">
          <LiveMapCanvas lines={lines} stops={stops} markers={markers} hidden={hidden} own={own} onTraffic={setTraffic} embedded={embedded} />
        </div>
      </div>
      <p role="status" className={own.shown || own.problem ? "mt-2 text-sm" : "sr-only"}>
        {own.problem === "blocked"
          ? "Location is blocked for this site. Allow it in your browser's site settings, then try again."
          : own.problem === "unavailable"
            ? "Your phone can't find its location. Check that location services are on."
            : own.fix
              ? `The blue dot is your phone, accurate to about ${Math.round(own.fix.accuracy_m)} m. ${sharing ? "Others see only the stop your vehicle is near." : "Only you can see it."}`
              : own.shown && "Finding your phone…"}
      </p>
      {traffic && (
        <p className="mt-2 text-sm">
          Road traffic from Google: green is moving, orange is slow, red is heavy. It doesn&apos;t change trip plans.
        </p>
      )}
      {!embedded && modes.length > 0 && (
        <fieldset className="mt-3 flex flex-wrap gap-1.5">
          <legend className="sr-only">Show vehicles</legend>
          {modes.map((mode) => (
            <CheckChip
              key={mode}
              checked={!hidden.includes(mode)}
              onChange={() => setHidden((current) => (current.includes(mode) ? current.filter((m) => m !== mode) : [...current, mode]))}
              color={MODE_CONFIG[mode].hex}
            >
              {MODE_CONFIG[mode].label}
            </CheckChip>
          ))}
        </fieldset>
      )}
      {!embedded && (
        <>
          <p className="mt-3 text-sm text-muted-foreground">
            {status === "unavailable"
              ? "No connection, so alerts and shared rides are missing."
              : `${snapshot?.events.length ?? 0} verified alerts, ${snapshot?.pending.length ?? 0} pending, ${snapshot?.shared_rides.length ?? 0} shared ride${snapshot?.shared_rides.length === 1 ? "" : "s"}.`}{" "}
            <Link href="/alerts" className="font-medium text-foreground underline underline-offset-4">
              See alerts
            </Link>
          </p>
          <p className="mt-1 text-xs text-muted-foreground">
            White dots are stops. Colored dots are verified alerts, dashed rings are pending, plates are vehicles shared by riders at their nearest stop. Arrows show which way each route runs.{" "}
            {modes.length > 0 ? "Dashed lines join stops where the exact road isn't traced yet." : "Routes are still being added."}
          </p>
        </>
      )}
    </div>
  );
}
