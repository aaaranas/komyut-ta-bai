"use client";

import { useState } from "react";
import RoutePlate from "@/components/common/RoutePlate";
import ShareTripButton from "@/components/plan/ShareTripButton";
import type { Itinerary } from "@/core/planner";
import { DISCOUNT_FOR, formatPeso } from "@/core/transit/fare";
import { formatClock, formatDuration } from "@/core/transit/time";
import type { Stop } from "@/core/transit/types";
import { routeTitle } from "@/lib/presentation";

interface Props {
  itinerary: Itinerary;
  origin: Stop;
  destination: Stop;
}

function FarePair({ fare, discounted }: { fare: number; discounted: number }) {
  return (
    <dd className="flex shrink-0 gap-3 text-right tabular-nums">
      <span className="w-16">
        <span className="sr-only">Regular </span>
        {formatPeso(fare)}
      </span>
      <span className="w-24">
        <span className="sr-only">Student, senior, PWD </span>
        {formatPeso(discounted)}
      </span>
    </dd>
  );
}

/** The two numbers a commuter decides on, then the vehicles in order. */
export default function ItinerarySummary({ itinerary, origin, destination }: Props) {
  const [showFares, setShowFares] = useState(false);
  const breakdown = [
    `${formatDuration(itinerary.riding_mins)} riding`,
    itinerary.waiting_mins >= 1 && `${formatDuration(itinerary.waiting_mins)} waiting`,
    itinerary.walking_mins >= 1 && `${formatDuration(itinerary.walking_mins)} walking`,
  ].filter(Boolean);
  const rides = itinerary.legs.filter((leg) => leg.kind === "ride");

  return (
    <section aria-label="Trip summary" className="rounded-xl border bg-card p-4">
      <div className="flex items-start justify-between gap-4">
        <div className="shrink-0">
          <p className="text-4xl font-bold leading-none tracking-tight tabular-nums">
            {formatDuration(itinerary.total_mins)}
          </p>
          <p className="mt-2 text-sm tabular-nums text-muted-foreground">
            {formatClock(itinerary.depart_at)} to {formatClock(itinerary.arrive_at)}
          </p>
        </div>
        <div className="text-right">
          <p className="text-2xl font-bold leading-9 tracking-tight tabular-nums">{formatPeso(itinerary.fare)}</p>
          {itinerary.fare > 0 && (
            <p className="mt-2 text-sm tabular-nums text-muted-foreground">
              {formatPeso(itinerary.discounted_fare)} {DISCOUNT_FOR}
            </p>
          )}
        </div>
      </div>

      <ol className="mt-4 flex flex-wrap border-t pt-4 items-center gap-y-2" aria-label="Vehicles in order">
        {rides.map((leg, index) =>
          leg.kind === "ride" ? (
            <li key={index} className="flex items-center">
              {index > 0 && <span className="mx-1.5 h-0.5 w-3 rounded-full bg-input" aria-hidden="true" />}
              <RoutePlate route={leg.route} size="sm" />
            </li>
          ) : null
        )}
      </ol>

      <div className="mt-3 flex flex-wrap items-center justify-between gap-x-4 gap-y-2 text-sm">
        <p className="text-muted-foreground">{breakdown.join(", ")}</p>
        <div className="flex items-center gap-4">
          <button
            type="button"
            onClick={() => setShowFares((open) => !open)}
            aria-expanded={showFares}
            className="font-medium text-muted-foreground underline-offset-4 hover:text-foreground hover:underline"
          >
            {showFares ? "Hide fares" : "Fares"}
          </button>
          <ShareTripButton origin={origin} destination={destination} itinerary={itinerary} />
        </div>
      </div>

      {showFares && (
        <dl className="mt-3 divide-y border-t text-sm">
          <div className="flex justify-end gap-3 py-2 text-xs text-muted-foreground" aria-hidden="true">
            <span className="w-16 text-right">Regular</span>
            <span className="w-24 text-right">Student, senior, PWD</span>
          </div>
          {rides.map((leg, index) =>
            leg.kind === "ride" ? (
              <div key={index} className="flex items-center justify-between gap-3 py-2">
                <dt className="flex min-w-0 items-center gap-2">
                  <RoutePlate route={leg.route} size="sm" />
                  <span className="truncate">{routeTitle(leg.route)}</span>
                </dt>
                <FarePair fare={leg.fare} discounted={leg.discounted_fare} />
              </div>
            ) : null
          )}
          <div className="flex justify-between py-2 font-semibold">
            <dt>Total</dt>
            <FarePair fare={itinerary.fare} discounted={itinerary.discounted_fare} />
          </div>
        </dl>
      )}
    </section>
  );
}
