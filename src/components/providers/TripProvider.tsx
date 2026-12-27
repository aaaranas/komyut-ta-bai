"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import { useConditions } from "@/components/providers/ConditionsProvider";
import { useIdentity } from "@/components/providers/IdentityProvider";
import { hopMinutes, type Itinerary } from "@/core/planner";
import { allows, tripNeedsLocation } from "@/core/sensing/consent";
import { RIDE_SHARING_POLICY } from "@/core/sensing/policy";
import { deriveSegments, detectDeviation, trimTrace, type TracePoint } from "@/core/sensing/traces";
import { getRoute, getRouteGeometry, orderedStopsOf, stopInScope } from "@/core/transit/catalog";
import { nearest } from "@/core/transit/geo";
import { useScreenWakeLock, type WakeLockState } from "@/hooks/useScreenWakeLock";
import { api, errorMessage } from "@/lib/api";
import { readConsent, useConsent } from "@/lib/consent";
import { watchLocation, type Fix } from "@/lib/location";
import { STORAGE_KEYS } from "@/lib/storage";

export interface ActiveTrip {
  itinerary: Itinerary;
  origin_id: string;
  destination_id: string;
  started_at: number;
}

interface RideWindow {
  route_id: string;
  from: number;
  to: number | null;
}

/** "on" shows the visible indicator; everything else means no location is read. */
export type LocationState = "off" | "on" | "paused" | "blocked";

interface TripValue {
  trip: ActiveTrip | null;
  /** The ride the commuter says they are on. */
  ridingRouteId: string | null;
  location: Fix | null;
  locationState: LocationState;
  wakeLock: WakeLockState;
  /** A finished trip waiting for the check-in; `route_id` is the last ride they said they boarded. */
  finished: { trip: ActiveTrip; route_id: string | null } | null;
  message: string | null;
  start: (trip: Omit<ActiveTrip, "started_at">) => void;
  replaceItinerary: (itinerary: Itinerary) => void;
  board: (routeId: string) => void;
  leaveRide: () => void;
  pauseLocation: (paused: boolean) => void;
  end: () => Promise<void>;
  closeCheckIn: () => void;
  dismissMessage: () => void;
}

const TripContext = createContext<TripValue | null>(null);

/** A forgotten trip ends by itself, and its location reading with it. */
const MAX_TRIP_MS = 4 * 60 * 60_000;
/** Vehicles are shown at a stop only when the phone is reasonably near one. */
const SHARE_WITHIN_KM = 1.5;

function restoreTrip(): ActiveTrip | null {
  try {
    const trip = JSON.parse(sessionStorage.getItem(STORAGE_KEYS.activeTrip) ?? "null") as ActiveTrip | null;
    return trip && Date.now() - trip.started_at < MAX_TRIP_MS ? trip : null;
  } catch {
    return null;
  }
}

function rememberTrip(trip: ActiveTrip | null): void {
  try {
    if (trip) sessionStorage.setItem(STORAGE_KEYS.activeTrip, JSON.stringify(trip));
    else sessionStorage.removeItem(STORAGE_KEYS.activeTrip);
  } catch {
    // The trip just won't survive a reload.
  }
}

function rememberRide(routeId: string | null): void {
  try {
    if (routeId) sessionStorage.setItem(STORAGE_KEYS.activeRide, routeId);
    else sessionStorage.removeItem(STORAGE_KEYS.activeRide);
  } catch {
    // After a reload the rider taps the ride again.
  }
}

/**
 * The active trip. Location is read only while a trip is active and only if
 * an opted-in feature needs it. Fixes stay in memory on this phone: at the end
 * of the trip its first and last stretch are dropped, the rest is reduced to
 * stop-to-stop times, and only those are sent.
 */
export function TripProvider({ children }: { children: React.ReactNode }) {
  const consent = useConsent();
  const { canContribute } = useIdentity();
  const { refresh } = useConditions();
  const [trip, setTrip] = useState<ActiveTrip | null>(null);
  const [ridingRouteId, setRidingRouteId] = useState<string | null>(null);
  const [location, setLocation] = useState<Fix | null>(null);
  const [paused, setPaused] = useState(false);
  const [blocked, setBlocked] = useState(false);
  const [finished, setFinished] = useState<TripValue["finished"]>(null);
  const [message, setMessage] = useState<string | null>(null);
  const points = useRef<TracePoint[]>([]);
  const rides = useRef<RideWindow[]>([]);
  const lastShared = useRef(0);
  const sharedStop = useRef<string | null>(null);
  const sharing = useRef(false);

  useEffect(() => {
    // Only the browser has the trip saved before a reload.
    const restored = restoreTrip();
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setTrip(restored);
    const riding = restored && sessionStorage.getItem(STORAGE_KEYS.activeRide);
    if (!riding) return;
    // Still on the ride. The shared position from before the reload is withdrawn until the next fix.
    rides.current = [{ route_id: riding, from: Date.now(), to: null }];
    sharing.current = true;
    setRidingRouteId(riding);
  }, []);

  const wanted = trip !== null && canContribute && tripNeedsLocation(consent);
  const reading = wanted && !paused;
  const wakeLock = useScreenWakeLock(reading);

  useEffect(() => {
    if (!reading) return;
    const stop = watchLocation(
      (fix, at) => {
        setBlocked(false);
        setLocation(fix);
        if (allows(readConsent(), "travel_times")) points.current.push({ t: at, ...fix });
      },
      (refused) => {
        if (refused) setBlocked(true);
      }
    );
    return () => {
      stop();
      setLocation(null);
    };
  }, [reading]);

  // Turning travel-time sharing off drops what was captured so far.
  const tracing = allows(consent, "travel_times");
  useEffect(() => {
    if (!tracing) points.current = [];
  }, [tracing]);

  const stopSharing = useCallback(() => {
    if (!sharing.current) return;
    sharing.current = false;
    lastShared.current = 0;
    sharedStop.current = null;
    // The position also disappears by itself after a few minutes.
    void api.stopSharing().then(refresh).catch(() => {});
  }, [refresh]);

  const mayShare = allows(consent, "ride_sharing");
  useEffect(() => {
    const route = ridingRouteId ? getRoute(ridingRouteId) : undefined;
    if (!route || !mayShare || !reading) return stopSharing();
    if (!location || Date.now() - lastShared.current < RIDE_SHARING_POLICY.min_interval_s * 1000) return;
    const near = nearest(location, orderedStopsOf(route).filter((stop) => stopInScope(stop.id)), 1)[0];
    if (!near || near.km > SHARE_WITHIN_KM) return;
    lastShared.current = Date.now();
    sharing.current = true;
    const moved = sharedStop.current !== near.item.id;
    sharedStop.current = near.item.id;
    void api
      .shareRide(route.id, near.item.id)
      .then(() => {
        // The rider's own map shows the vehicle at its new stop without waiting for the next update.
        if (moved) void refresh();
      })
      .catch((caught) => setMessage(errorMessage(caught, "Your ride could not be shared.")));
  }, [location, mayShare, reading, ridingRouteId, stopSharing, refresh]);

  const leaveRide = useCallback(() => {
    const open = rides.current.at(-1);
    if (open && open.to === null) open.to = Date.now();
    rememberRide(null);
    setRidingRouteId(null);
  }, []);

  const board = useCallback(
    (routeId: string) => {
      leaveRide();
      rides.current.push({ route_id: routeId, from: Date.now(), to: null });
      rememberRide(routeId);
      setRidingRouteId(routeId);
    },
    [leaveRide]
  );

  const start = useCallback((next: Omit<ActiveTrip, "started_at">) => {
    const started = { ...next, started_at: Date.now() };
    points.current = [];
    rides.current = [];
    setPaused(false);
    setMessage(null);
    setFinished(null);
    setTrip(started);
    rememberTrip(started);
  }, []);

  const replaceItinerary = useCallback((itinerary: Itinerary) => {
    setTrip((current) => {
      if (!current) return null;
      const next = { ...current, itinerary };
      rememberTrip(next);
      return next;
    });
  }, []);

  const submitTraces = useCallback(async () => {
    const captured = trimTrace(points.current);
    points.current = [];
    if (!canContribute || !allows(readConsent(), "travel_times")) return;
    let accepted = 0;
    for (const ride of rides.current) {
      const route = getRoute(ride.route_id);
      if (!route) continue;
      const order = orderedStopsOf(route);
      const own = captured.filter((point) => point.t >= ride.from && point.t <= (ride.to ?? Infinity));
      const { segments, quality } = deriveSegments(route, order, own, (from, to) => hopMinutes(route.id, from, to));
      const deviation = detectDeviation(getRouteGeometry(route.id), order, own);
      if (segments.length === 0 && !deviation) continue;
      accepted += (await api.submitTrace({ route_id: route.id, segments, quality, deviation })).accepted;
    }
    if (accepted > 0) setMessage(`Shared ${accepted} stop-to-stop time${accepted === 1 ? "" : "s"}. Thank you.`);
  }, [canContribute]);

  const end = useCallback(async () => {
    if (!trip) return;
    leaveRide();
    const lastRide = rides.current.at(-1)?.route_id;
    setTrip(null);
    rememberTrip(null);
    setFinished({ trip, route_id: lastRide ?? null });
    try {
      await submitTraces();
    } catch (caught) {
      setMessage(errorMessage(caught, "Your travel times could not be sent."));
    } finally {
      rides.current = [];
    }
  }, [trip, leaveRide, submitTraces]);

  useEffect(() => {
    if (!trip) return;
    const timer = setTimeout(() => void end(), Math.max(MAX_TRIP_MS - (Date.now() - trip.started_at), 0));
    return () => clearTimeout(timer);
  }, [trip, end]);

  const locationState: LocationState = !wanted ? "off" : paused ? "paused" : blocked ? "blocked" : "on";
  const value = useMemo<TripValue>(
    () => ({
      trip,
      ridingRouteId,
      location,
      locationState,
      wakeLock,
      finished,
      message,
      start,
      replaceItinerary,
      board,
      leaveRide,
      pauseLocation: setPaused,
      end,
      closeCheckIn: () => setFinished(null),
      dismissMessage: () => setMessage(null),
    }),
    [trip, ridingRouteId, location, locationState, wakeLock, finished, message, start, replaceItinerary, board, leaveRide, end]
  );
  return <TripContext.Provider value={value}>{children}</TripContext.Provider>;
}

export function useTrip(): TripValue {
  const value = useContext(TripContext);
  if (!value) throw new Error("useTrip must be used inside TripProvider");
  return value;
}
