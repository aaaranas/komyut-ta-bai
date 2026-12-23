"use client";

import dynamic from "next/dynamic";
import Link from "next/link";
import { useMemo, useState } from "react";
import type { LiveMarker, MapLine } from "@/components/map/LiveMapCanvas";
import { useConditions } from "@/components/providers/ConditionsProvider";
import { allRoutes, getRoute, getRouteGeometry, getStop, orderedStopsOf, scopeOf, scopedStops, stopInScope } from "@/core/transit/catalog";
import type { Mode } from "@/core/transit/types";
import { formatAge, minutesBetween } from "@/core/transit/time";
import { CATEGORY_CONFIG, MODE_CONFIG, MODE_ORDER, eventHeadline, routeCode, routeTitle } from "@/lib/presentation";
import { cn } from "@/lib/utils";

const LiveMapCanvas = dynamic(() => import("@/components/map/LiveMapCanvas"), {
  ssr: false,
  loading: () => <div className="grid h-full place-items-center bg-muted text-sm text-muted-foreground">Loading map…</div>,
});

/** Every mode's lines, verified and pending events, and rides people chose to share. */
export default function LiveMap() {
  const { snapshot, status } = useConditions();
  const [hidden, setHidden] = useState<Mode[]>([]);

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
            coordinates: traced ?? stops.map((stop): [number, number] => [stop.lng, stop.lat]),
          };
        })
        .filter((line) => line.coordinates.length > 1),
    []
  );
  const stops = useMemo(() => scopedStops().map(({ lng, lat, name }) => ({ lng, lat, name })), []);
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
      <div className="relative min-h-80 flex-1 overflow-hidden rounded-xl border">
        <div className="absolute inset-0">
          <LiveMapCanvas lines={lines} stops={stops} markers={markers} hidden={hidden} />
        </div>
      </div>
      <div className="scrollbar-thin -mx-4 mt-3 flex gap-2 overflow-x-auto px-4 pb-1" role="group" aria-label="Show vehicles">
        {modes.map((mode) => {
          const off = hidden.includes(mode);
          return (
            <button
              key={mode}
              type="button"
              aria-pressed={!off}
              onClick={() => setHidden((current) => (off ? current.filter((m) => m !== mode) : [...current, mode]))}
              className={cn(
                "inline-flex min-h-11 shrink-0 items-center gap-2 rounded-lg border px-3 text-sm font-medium",
                off && "border-dashed text-muted-foreground"
              )}
            >
              <span className={cn("h-1.5 w-5 rounded-full", off && "opacity-30")} style={{ backgroundColor: MODE_CONFIG[mode].hex }} aria-hidden="true" />
              {MODE_CONFIG[mode].label}
            </button>
          );
        })}
      </div>
      <p className="mt-2 text-sm text-muted-foreground">
        {status === "unavailable"
          ? "No connection, so alerts and shared rides are missing."
          : `${snapshot?.events.length ?? 0} verified alerts, ${snapshot?.pending.length ?? 0} pending, ${snapshot?.shared_rides.length ?? 0} shared ride${snapshot?.shared_rides.length === 1 ? "" : "s"}.`}{" "}
        <Link href="/alerts" className="font-medium text-foreground underline underline-offset-4">
          See alerts
        </Link>
      </p>
      <p className="mt-1 text-xs text-muted-foreground">
        Solid dots are verified, dashed rings are pending, plates are vehicles shared by riders at their nearest stop.
        Dashed lines join stops where the exact road isn&apos;t traced yet.
      </p>
    </div>
  );
}
