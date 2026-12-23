"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import AnswerButtons from "@/components/alerts/AnswerButtons";
import EventRow from "@/components/alerts/EventRow";
import { useConditions } from "@/components/providers/ConditionsProvider";
import { useIdentity } from "@/components/providers/IdentityProvider";
import { useTrip } from "@/components/providers/TripProvider";
import CheckInSheet from "@/components/trip/CheckInSheet";
import { Button } from "@/components/ui/button";
import { Sheet } from "@/components/ui/sheet";
import { planJourney, type Itinerary } from "@/core/planner";
import { allows } from "@/core/sensing/consent";
import { CONFIRM_RADIUS_M } from "@/core/sensing/policy";
import { getRoute, getStop, scopedStops } from "@/core/transit/catalog";
import { haversineKm, nearest } from "@/core/transit/geo";
import { departureTimeOf, formatDuration } from "@/core/transit/time";
import { useMyTripEvents, type AffectedTrip } from "@/hooks/useMyTripEvents";
import { useAnsweredEvents } from "@/lib/answered";
import { useConsent } from "@/lib/consent";
import { notify } from "@/lib/notify";
import { eventHeadline, routeTitle } from "@/lib/presentation";

const REPLAN_FROM_KM = 1;
const signature = (itinerary: Itinerary) => itinerary.legs.map((leg) => (leg.kind === "ride" ? leg.route.id : "walk")).join(">");

/** Reroute, check-in, and confirmation questions, one at a time and in that order. */
export default function TripDialogs() {
  const affected = useMyTripEvents();
  const { trip, finished } = useTrip();
  const [kept, setKept] = useState<string[]>([]);
  useProblemNotifications(affected);

  const active = affected.find((candidate) => candidate.active);
  const known = new Set([...(trip?.itinerary.event_ids ?? []), ...kept]);
  const fresh = active?.events.filter((event) => !known.has(event.id)) ?? [];

  if (active && fresh.length > 0) {
    return (
      <RerouteSheet
        key={fresh.map((event) => event.id).join()}
        trip={{ ...active, events: fresh }}
        onKeep={() => setKept((ids) => [...ids, ...fresh.map((event) => event.id)])}
      />
    );
  }
  if (finished) return <CheckInSheet />;
  return <ConfirmPrompt />;
}

/** One system notification per event and trip, while the app is open in the background. */
function useProblemNotifications(affected: AffectedTrip[]) {
  const sent = useRef(new Set<string>());
  useEffect(() => {
    for (const trip of affected) {
      for (const event of trip.events) {
        const key = `${event.id}:${trip.name}`;
        if (sent.current.has(key)) continue;
        sent.current.add(key);
        const place = getStop(event.stop_id)?.name ?? "your route";
        void notify(
          `${eventHeadline(event.category, event.details)} at ${place}`,
          trip.active ? "This affects your trip. Open to see another route." : `This affects ${trip.name}.`,
          `/alerts/${encodeURIComponent(event.id)}`
        );
      }
    }
  }, [affected]);
}

function RerouteSheet({ trip, onKeep }: { trip: AffectedTrip; onKeep: () => void }) {
  const { compiled } = useConditions();
  const { location, replaceItinerary } = useTrip();
  const [here] = useState(location);

  const alternative = useMemo(() => {
    const near = here ? nearest(here, scopedStops(), 1)[0] : undefined;
    const origin = near && near.km <= REPLAN_FROM_KM && near.item.id !== trip.destination_id ? near.item.id : trip.origin_id;
    const outcome = planJourney({
      origin,
      destination: trip.destination_id,
      preference: "fastest",
      depart: departureTimeOf(new Date()),
      conditions: compiled ?? undefined,
    });
    return outcome.status === "ok" && signature(outcome.itinerary) !== signature(trip.itinerary) ? outcome.itinerary : null;
  }, [compiled, here, trip]);

  return (
    <Sheet title="New problem on your trip" onClose={onKeep}>
      <ul className="mt-2 divide-y">
        {trip.events.map((event) => (
          <li key={event.id}>
            <EventRow event={event} variant="trip" />
          </li>
        ))}
      </ul>
      <p className="mt-2 text-base">
        {trip.mins_now === null
          ? "Your planned route passes a verified closure."
          : `Your planned route would take about ${formatDuration(trip.mins_now)} from the start.`}
      </p>
      {alternative ? (
        <div className="mt-3 rounded-xl border-2 border-foreground p-4">
          <p className="text-sm font-semibold">Other route from {alternative.legs[0].from.name}</p>
          <p className="mt-1 text-2xl font-extrabold tabular-nums">{formatDuration(alternative.total_mins)}</p>
          <ul className="mt-1 text-sm">
            {alternative.legs.map((leg, index) =>
              leg.kind === "ride" ? (
                <li key={index}>
                  {routeTitle(leg.route)}, get off at {leg.to.name}
                </li>
              ) : null
            )}
          </ul>
        </div>
      ) : (
        <p className="mt-2 text-base">
          {trip.mins_now === null
            ? "No route around it was found. Wait somewhere safe until it clears, or plan again from another stop."
            : "No better route was found. Keep your route and allow extra time."}
        </p>
      )}
      <div className="mt-5 grid gap-2">
        {alternative && (
          <Button size="lg" onClick={() => replaceItinerary(alternative)}>
            Switch route
          </Button>
        )}
        <Button size="lg" variant="outline" onClick={onKeep}>
          {trip.mins_now === null && !alternative ? "OK" : "Keep my route"}
        </Button>
      </div>
    </Sheet>
  );
}

/** Asks an opted-in, signed-in rider about a pending report close by. Matching happens on the phone. */
function ConfirmPrompt() {
  const { snapshot } = useConditions();
  const { canContribute } = useIdentity();
  const { trip, location } = useTrip();
  const consent = useConsent();
  const answered = useAnsweredEvents();
  const [skipped, setSkipped] = useState<string[]>([]);

  if (!trip || !location || !canContribute || !allows(consent, "confirm_prompts") || !allows(consent, "reporting")) return null;
  const event = snapshot?.pending.find((candidate) => {
    const stop = getStop(candidate.stop_id);
    return (
      stop &&
      !candidate.replay &&
      !answered.includes(candidate.id) &&
      !skipped.includes(candidate.id) &&
      haversineKm(location, stop) * 1000 <= CONFIRM_RADIUS_M
    );
  });
  if (!event) return null;
  const skip = () => setSkipped((ids) => [...ids, event.id]);
  const route = event.route_id ? getRoute(event.route_id) : undefined;

  return (
    <Sheet key={event.id} title="Can you see this?" onClose={skip}>
      <p className="mt-2 text-base">
        Someone reported <span className="font-semibold">{eventHeadline(event.category, event.details).toLowerCase()}</span> at{" "}
        <span className="font-semibold">{getStop(event.stop_id)?.name}</span>
        {route && ` on ${routeTitle(route)}`}. Is it there now?
      </p>
      <AnswerButtons event={event} gated={false} onDone={skip} />
      <p className="mt-3 text-sm text-muted-foreground">Don&apos;t answer while driving, and don&apos;t go closer to check.</p>
    </Sheet>
  );
}
