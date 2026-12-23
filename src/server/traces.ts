import { hopMinutes } from "@/core/planner";
import { checkSegment } from "@/core/sensing/traces";
import type { RouteDeviation, SegmentObservation } from "@/core/sensing/types";
import { getRoute, getStop, stopInScope } from "@/core/transit/catalog";
import { recordConsent, requireConsent } from "@/server/consent";
import { HttpError, newId } from "@/server/http";
import { ensurePseudonym } from "@/server/identity";
import { requireActiveAccount } from "@/server/reports";
import { invalidateSnapshot } from "@/server/sensing";
import { store } from "@/server/store";
import { finite } from "@/server/validation";

const MAX_SEGMENTS = 200;
const MAX_AGE_MINS = 6 * 60;

interface SegmentInput {
  from_stop_id: string;
  to_stop_id: string;
  minutes: number;
  observed_at: string;
}

function isSegmentInput(value: unknown): value is SegmentInput {
  const s = value as Record<string, unknown>;
  return (
    typeof s === "object" &&
    s !== null &&
    typeof s.from_stop_id === "string" &&
    typeof s.to_stop_id === "string" &&
    typeof s.minutes === "number" &&
    typeof s.observed_at === "string"
  );
}

/** A route deviation found on the phone: the nearest stop and a rounded distance. */
function parseDeviation(raw: unknown, routeId: string, contributor: string, now: Date): RouteDeviation | null {
  const given = (raw ?? {}) as Record<string, unknown>;
  const { near_stop_id: stopId, max_distance_m: distance } = given;
  if (typeof stopId !== "string" || !getRoute(routeId)?.stop_ids.includes(stopId) || !finite(distance)) return null;
  if (distance <= 0 || distance > 20_000) return null;
  return {
    id: newId("d"),
    route_id: routeId,
    near_stop_id: stopId,
    max_distance_m: Math.round(distance),
    contributor,
    observed_at: now.toISOString(),
  };
}

/**
 * Accepts stop-to-stop segments derived on the device from a consented
 * ride trace. The server re-checks each one (adjacent hop on this route,
 * plausible speed and duration, recent) before it counts toward any
 * aggregate; raw GPS fixes are never sent.
 */
export async function submitTrace(body: Record<string, unknown>, contributor: string) {
  const consent = requireConsent(body.consent, "travel_times");
  const route = typeof body.route_id === "string" ? getRoute(body.route_id) : undefined;
  if (!route) throw new HttpError(400, "Unknown route.");
  const raw = Array.isArray(body.segments) ? body.segments.slice(0, MAX_SEGMENTS) : [];
  const quality = (body.quality ?? {}) as Record<string, unknown>;
  const now = new Date();
  const traceId = newId("t");

  const accepted: SegmentObservation[] = [];
  const rejected: string[] = [];
  for (const item of raw) {
    if (!isSegmentInput(item)) {
      rejected.push("malformed segment");
      continue;
    }
    const from = getStop(item.from_stop_id);
    const to = getStop(item.to_stop_id);
    const baseline = hopMinutes(route.id, item.from_stop_id, item.to_stop_id);
    const ageMins = (now.getTime() - new Date(item.observed_at).getTime()) / 60_000;
    if (!from || !to || baseline === undefined) {
      rejected.push(`${item.from_stop_id} → ${item.to_stop_id}: not a hop on ${route.name}`);
      continue;
    }
    if (!(ageMins >= 0 && ageMins <= MAX_AGE_MINS)) {
      rejected.push(`${from.name} → ${to.name}: timestamp out of range`);
      continue;
    }
    const verdict = checkSegment(from, to, item.minutes, baseline);
    if (verdict) {
      rejected.push(`${from.name} → ${to.name}: ${verdict}`);
      continue;
    }
    accepted.push({
      id: newId("s"),
      route_id: route.id,
      from_stop_id: from.id,
      to_stop_id: to.id,
      minutes: item.minutes,
      observed_at: new Date(item.observed_at).toISOString(),
      contributor,
      trace_id: traceId,
      replay: null,
    });
  }

  const deviation = parseDeviation(body.deviation, route.id, contributor, now);

  await store.write((db) => {
    requireActiveAccount(db, contributor);
    ensurePseudonym(db, contributor);
    recordConsent(db, contributor, consent);
    db.segments.push(...accepted);
    if (deviation) db.deviations.push(deviation);
    db.traces.push({
      id: traceId,
      contributor,
      route_id: route.id,
      submitted_at: now.toISOString(),
      points_total: typeof quality.points_total === "number" ? quality.points_total : 0,
      points_used: typeof quality.points_used === "number" ? quality.points_used : 0,
      accepted_segments: accepted.length,
      rejected_segments: rejected.length,
    });
  });
  invalidateSnapshot();
  return { trace_id: traceId, accepted: accepted.length, rejected };
}

/**
 * Updates the opted-in rider's vehicle position. Only the stop the vehicle is
 * near is sent, one row per account, dropped after a few minutes.
 */
export async function shareRide(body: Record<string, unknown>, contributor: string) {
  const consent = requireConsent(body.consent, "ride_sharing");
  const route = typeof body.route_id === "string" ? getRoute(body.route_id) : undefined;
  const stopId = typeof body.stop_id === "string" ? body.stop_id : "";
  if (!route?.stop_ids.includes(stopId) || !stopInScope(stopId)) throw new HttpError(400, "That ride does not stop there.");
  if (route.mode === "ferry") throw new HttpError(400, "Ferries follow a schedule and are not tracked.");
  const now = new Date().toISOString();
  await store.write((db) => {
    requireActiveAccount(db, contributor);
    ensurePseudonym(db, contributor);
    recordConsent(db, contributor, consent);
    const current = db.shared_rides.find((ride) => ride.contributor === contributor);
    if (current && current.route_id === route.id) {
      current.stop_id = stopId;
      current.updated_at = now;
      return;
    }
    // A new ride gets a new public id, so trips can't be linked to each other.
    db.shared_rides = db.shared_rides.filter((ride) => ride.contributor !== contributor);
    db.shared_rides.push({ id: newId("v"), contributor, route_id: route.id, stop_id: stopId, updated_at: now });
  });
  invalidateSnapshot();
  return { shared: true };
}

/** Removes the rider's shared position at once. */
export async function stopSharing(contributor: string) {
  await store.write((db) => {
    db.shared_rides = db.shared_rides.filter((ride) => ride.contributor !== contributor);
  });
  invalidateSnapshot();
  return { shared: false };
}
