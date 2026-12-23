import type { WeatherSnapshot } from "@/core/hazards/rainfall";
import { forecastEffects } from "@/core/hazards/rainfall";
import type { HazardNotice, HazardSourceStatus } from "@/core/hazards/types";
import type { ConditionEffect } from "@/core/planner/conditions";
import { travelTimeEffects } from "@/core/sensing/effects";
import { timeBinOf } from "@/core/sensing/traces";
import type { TransitEvent, TravelTimeAggregate } from "@/core/sensing/types";
import { cebuDepartureTime } from "@/core/transit/time";

/** Where reports live: a local JSON file, a temporary directory (may reset), or PostgreSQL. */
export type StorageMode = "file" | "temporary" | "postgres";

/**
 * An event as other people see it: what, where, how well supported, and what
 * it does to routes. Report ids and per-contributor weights stay on the server.
 */
export interface PublicEvent extends Omit<TransitEvent, "evidence_ids" | "weights"> {
  effect: ConditionEffect | null;
  consequence: string;
}

/** An approximate, anonymous vehicle position shared by an opted-in rider. */
export interface SharedRide {
  id: string;
  route_id: string;
  /** The stop the vehicle was last near; exact coordinates are never sent. */
  stop_id: string;
  updated_at: string;
}

/**
 * Everything the client needs to enrich the baseline plan, served by
 * `GET /api/conditions`.
 */
export interface ConditionsSnapshot {
  generated_at: string;
  /** Time the events were evaluated at (differs from now only in the lab). */
  as_of: string;
  storage: StorageMode;
  policy_version: string;
  dataset_version: string;
  /** Published events; these change routes. */
  events: PublicEvent[];
  /** Held events, shown as pending and never used for routing. */
  pending: PublicEvent[];
  /** Medians with enough rides behind them, for every time bin. */
  travel_times: TravelTimeAggregate[];
  shared_rides: SharedRide[];
  hazards: {
    sources: HazardSourceStatus[];
    notices: HazardNotice[];
  };
  /** Rainfall forecast (off unless enabled); null when the snapshot is for another instant. */
  weather: WeatherSnapshot | null;
}

/** A forecast only describes the next hour or so. */
const FORECAST_HORIZON_MS = 60 * 60_000;

/**
 * Graph effects for a trip leaving at `departure`: events still expected to be
 * in effect then, and travel times observed at that time of day. A full bus
 * now says nothing about a trip tomorrow.
 */
export function effectsAt(snapshot: ConditionsSnapshot, departure: Date): ConditionEffect[] {
  const at = Math.max(departure.getTime(), new Date(snapshot.as_of).getTime());
  const ahead = at - new Date(snapshot.as_of).getTime();
  return [
    ...snapshot.events
      .filter((event) => event.effect && (event.expires_at === null || new Date(event.expires_at).getTime() > at))
      .map((event) => event.effect!),
    ...travelTimeEffects(snapshot.travel_times, timeBinOf(cebuDepartureTime(departure))),
    ...(snapshot.weather?.status === "ok" && ahead <= FORECAST_HORIZON_MS ? forecastEffects(snapshot.weather.alerts) : []),
  ];
}
