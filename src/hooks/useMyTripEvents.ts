"use client";

import { useMemo, useState } from "react";
import { useConditions } from "@/components/providers/ConditionsProvider";
import { useTrip } from "@/components/providers/TripProvider";
import { planOptions, retimeItinerary, type Itinerary } from "@/core/planner";
import type { PublicEvent } from "@/core/snapshot";
import { departureTimeOf } from "@/core/transit/time";
import { useSavedTrips } from "@/lib/saved-trips";

export interface AffectedTrip {
  name: string;
  active: boolean;
  origin_id: string;
  destination_id: string;
  itinerary: Itinerary;
  /** Published events that change this trip right now. */
  events: PublicEvent[];
  /** Minutes the trip takes under current conditions; null when a closure blocks it. */
  mins_now: number | null;
}

/** The active trip and saved trips that published events affect right now. */
export function useMyTripEvents(): AffectedTrip[] {
  const { trip } = useTrip();
  const saved = useSavedTrips();
  const { compiled, eventsById } = useConditions();
  const [openedAt] = useState(() => new Date());
  const depart = useMemo(() => departureTimeOf(openedAt), [openedAt]);

  const usual = useMemo(
    () =>
      saved.flatMap(({ fromId, toId, fromName, toName }) =>
        planOptions({ origin: fromId, destination: toId, depart }).map(({ itinerary }) => ({
          name: `${fromName} to ${toName}`,
          active: false,
          origin_id: fromId,
          destination_id: toId,
          itinerary,
        }))
      ),
    [saved, depart]
  );

  return useMemo(() => {
    if (!compiled) return [];
    const active = trip
      ? [{ name: "your trip", active: true, origin_id: trip.origin_id, destination_id: trip.destination_id, itinerary: trip.itinerary }]
      : [];
    return [...active, ...usual].flatMap((candidate) => {
      const retimed = retimeItinerary(candidate.itinerary, {
        origin: candidate.origin_id,
        destination: candidate.destination_id,
        preference: "fastest",
        depart,
        conditions: compiled,
      });
      const ids = retimed.status === "ok" ? retimed.itinerary.event_ids : retimed.event_ids;
      const events = [...new Set(ids)].map((id) => eventsById.get(id)).filter((event) => event !== undefined);
      return events.length === 0 ? [] : [{ ...candidate, events, mins_now: retimed.status === "ok" ? retimed.itinerary.total_mins : null }];
    });
  }, [compiled, eventsById, trip, usual, depart]);
}
