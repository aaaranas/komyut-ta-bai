import { hazardNotices, officialEvidence } from "@/core/hazards/interpret";
import type { WeatherSnapshot } from "@/core/hazards/rainfall";
import { HAZARD_SOURCES, disconnectedStatus } from "@/core/hazards/sources";
import { describeEffect, eventEffect, type EffectContext } from "@/core/sensing/effects";
import { isPending, isPublished, reportEvidence, runPipeline } from "@/core/sensing/events";
import { POLICY_VERSION, RIDE_SHARING_POLICY } from "@/core/sensing/policy";
import { aggregateTravelTimes, isSupported } from "@/core/sensing/traces";
import type { Evidence, ReportOutcome, Reputation, TransitEvent } from "@/core/sensing/types";
import type { ConditionsSnapshot, PublicEvent, SharedRide, StorageMode } from "@/core/snapshot";
import { allStops, datasetVersion, getRoute, scopedStops } from "@/core/transit/catalog";
import { routeCode } from "@/core/transit/naming";
import { headwayAt } from "@/core/transit/service";
import { cebuDepartureTime } from "@/core/transit/time";
import { philSensorsStatus } from "@/server/hazards/philsensors";
import { store, type Database } from "@/server/store";
import { currentWeather } from "@/server/weather";

export interface SensingState {
  reputations: Map<string, Reputation>;
  outcomes: ReportOutcome[];
  evidence: Evidence[];
  events: TransitEvent[];
}

/**
 * The verification pipeline over stored data, evaluated at `now`. Closed-pilot
 * test reports are left out here, so they can never become public.
 */
export function evaluateSensing(db: Readonly<Database>, now: Date): SensingState {
  const evidence = [
    ...reportEvidence(db.reports.filter((report) => !report.test)),
    ...officialEvidence(db.official, allStops(), now),
  ];
  return { evidence, ...runPipeline(evidence, now) };
}

function effectContext(now: Date): EffectContext {
  const { dow, minutes } = cebuDepartureTime(now);
  return { getRoute, headwayOf: (route) => headwayAt(route, minutes, dow) };
}

export function publicEvent(event: TransitEvent, now: Date): PublicEvent {
  const effect = eventEffect(event, effectContext(now));
  const route = event.route_id ? getRoute(event.route_id) : undefined;
  // Report ids and contributor weights stay on the server.
  const { evidence_ids: _ids, weights: _weights, ...visible } = event;
  void _ids;
  void _weights;
  return { ...visible, effect, consequence: describeEffect(effect, route ? routeCode(route) : undefined) };
}

function sharedRides(db: Readonly<Database>, now: Date): SharedRide[] {
  const fresh = now.getTime() - RIDE_SHARING_POLICY.stale_after_mins * 60_000;
  return db.shared_rides
    .filter((ride) => new Date(ride.updated_at).getTime() >= fresh && new Date(ride.updated_at) <= now)
    .map(({ id, route_id, stop_id, updated_at }) => ({ id, route_id, stop_id, updated_at }));
}

export function buildSnapshot(
  db: Readonly<Database>,
  now: Date,
  storage: StorageMode,
  weather: WeatherSnapshot | null = null
): ConditionsSnapshot {
  const { events } = evaluateSensing(db, now);
  return {
    generated_at: new Date().toISOString(),
    as_of: now.toISOString(),
    storage,
    policy_version: POLICY_VERSION,
    dataset_version: datasetVersion(),
    events: events.filter(isPublished).map((event) => publicEvent(event, now)),
    pending: events.filter(isPending).map((event) => publicEvent(event, now)),
    // Only medians with enough rides and contributors leave the server.
    travel_times: aggregateTravelTimes(db.segments, now).filter(isSupported),
    shared_rides: sharedRides(db, now),
    hazards: {
      sources: [...HAZARD_SOURCES.map(disconnectedStatus), ...[philSensorsStatus()].filter((s) => s !== null)],
      notices: hazardNotices(db.official, allStops(), now),
    },
    weather,
  };
}

const SNAPSHOT_TTL_MS = 3_000;
let latest: { at: number; dataset: string; snapshot: Promise<ConditionsSnapshot> } | null = null;

/** Drops the shared snapshot, so a contributor sees the effect of their own report at once. */
export const invalidateSnapshot = () => void (latest = null);

/** The current snapshot, computed once per few seconds however many riders are polling. */
export function currentSnapshot(): Promise<ConditionsSnapshot> {
  const now = Date.now();
  if (latest && now - latest.at < SNAPSHOT_TTL_MS && latest.dataset === datasetVersion()) return latest.snapshot;
  const snapshot = (async () => {
    const [storage, weather] = await Promise.all([store.storageMode(), currentWeather(scopedStops())]);
    const built = await store.read((db) => buildSnapshot(db, new Date(), storage, weather));
    await markRouteResponses(built);
    return built;
  })();
  latest = { at: now, dataset: datasetVersion(), snapshot };
  snapshot.catch(invalidateSnapshot);
  return snapshot;
}

/**
 * Objective 4(b): stamps, from the server clock, the first route response
 * (conditions snapshot) that carried each published event. Writes only when
 * a snapshot carries an event not yet stamped.
 */
export async function markRouteResponses(snapshot: ConditionsSnapshot): Promise<void> {
  if (snapshot.events.length === 0) return;
  const at = snapshot.generated_at;
  const marked = await store.read((db) => new Set(db.propagation.map((mark) => mark.event_id)));
  const fresh = snapshot.events.filter((event) => !marked.has(event.id));
  if (fresh.length === 0) return;
  await store.write((db) => {
    const known = new Set(db.propagation.map((mark) => mark.event_id));
    for (const event of fresh) {
      if (known.has(event.id)) continue;
      db.propagation.push({ event_id: event.id, source_at: event.first_submitted_at, first_route_response_at: at });
    }
  });
}
