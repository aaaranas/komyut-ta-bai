import { CEBU_BOUNDS, distanceToLineM, haversineKm, isWithinCebu } from "@/core/transit/geo";
import { normalizeNetwork } from "@/core/transit/normalize";
import { inMetroCebu } from "@/core/transit/scope";
import { parseClock } from "@/core/transit/time";
import type { Network } from "@/core/transit/types";
import type { RouteRecord, StopRecord, TransferRecord } from "@/data/schema";

export interface ValidationIssue {
  level: "error" | "warning";
  code: string;
  message: string;
}

export interface ValidationReport {
  errors: ValidationIssue[];
  warnings: ValidationIssue[];
  summary: { stops: number; routes: number; routes_verified: number; unreachable_pairs: number };
}

export interface DatasetRecords {
  stops: StopRecord[];
  routes: RouteRecord[];
  transfers: TransferRecord[];
  geometry: Record<string, [number, number][]>;
}

const CLOCK = /^([01]\d|2[0-3]):[0-5]\d$/;
/** A stop is confirmed within this distance of its logged field position, or of its route line. */
const CONFIRM_M = 25;
const MAX_LISTED = 12;

const error = (code: string, message: string): ValidationIssue => ({ level: "error", code, message });
const warning = (code: string, message: string): ValidationIssue => ({ level: "warning", code, message });

function duplicates(ids: string[], kind: string): ValidationIssue[] {
  const seen = new Set<string>();
  const repeated = new Set<string>();
  for (const id of ids) (seen.has(id) ? repeated : seen).add(id);
  return [...repeated].map((id) => error("duplicate_id", `${kind} id "${id}" is used more than once.`));
}

function checkStop(stop: StopRecord): ValidationIssue[] {
  if (!Number.isFinite(stop.lat) || !Number.isFinite(stop.lng)) {
    return [error("missing_coordinates", `Stop "${stop.id}" has no usable coordinates.`)];
  }
  const issues: ValidationIssue[] = [];
  if (!isWithinCebu(stop)) {
    issues.push(
      error(
        "outside_cebu",
        `Stop "${stop.id}" at (${stop.lat}, ${stop.lng}) is outside Cebu (${CEBU_BOUNDS.minLat}–${CEBU_BOUNDS.maxLat}°N, ${CEBU_BOUNDS.minLng}–${CEBU_BOUNDS.maxLng}°E).`
      )
    );
  }
  if (stop.field_lat !== undefined && stop.field_lng !== undefined) {
    const m = haversineKm(stop, { lat: stop.field_lat, lng: stop.field_lng }) * 1000;
    if (m > CONFIRM_M) {
      issues.push(warning("field_mismatch", `Stop "${stop.id}" is ${Math.round(m)} m from its logged field position.`));
    }
  }
  return issues;
}

function checkRoute(route: RouteRecord, stops: Map<string, StopRecord>, line?: [number, number][]): ValidationIssue[] {
  const issues: ValidationIssue[] = [];
  const where = `Route "${route.id}"`;
  if (route.stops.length < 2) issues.push(error("broken_sequence", `${where} has fewer than 2 stops.`));
  const sequences = new Set<number>();
  for (const { stop_id, sequence } of route.stops) {
    if (!stops.has(stop_id)) issues.push(error("missing_stop", `${where} names stop "${stop_id}", which does not exist.`));
    if (sequences.has(sequence)) issues.push(error("broken_sequence", `${where} repeats sequence number ${sequence}.`));
    sequences.add(sequence);
  }
  const km = route.stop_km;
  if (km && (km.length !== route.stops.length || km[0] !== 0 || km.some((value, i) => i > 0 && !(value > km[i - 1])))) {
    issues.push(error("invalid_distance", `${where} needs one distance per stop, starting at 0 and increasing.`));
  }
  const fare = route.fare;
  if (!(fare.base_fare >= 0)) issues.push(error("invalid_fare", `${where} needs a base fare of zero or more.`));
  if ("per_km" in fare && !(fare.per_km >= 0)) issues.push(error("invalid_fare", `${where} needs a per-km fare of zero or more.`));
  if (!(route.duration_mins > 0)) issues.push(error("invalid_time", `${where} needs a positive duration.`));
  if (!(route.frequency_mins > 0)) issues.push(error("invalid_time", `${where} needs a positive headway.`));
  const clocks = [
    route.first_trip,
    route.last_trip,
    ...(route.schedule ?? []).flatMap((window) => [window.first_trip, window.last_trip]),
    ...(route.departures ?? []).flatMap((set) => set.times),
  ];
  for (const clock of clocks) {
    if (!CLOCK.test(clock)) issues.push(error("invalid_time", `${where} has the malformed time "${clock}" (use HH:MM).`));
  }
  if (route.unverified) issues.push(warning("unverified", `${where} is not verified yet.`));
  else if (route.source_tier === 3) {
    issues.push(warning("tier_3_only", `${where} is marked verified on a Tier 3 (community) source; confirm it with a Tier 1 or 2 source.`));
  } else if (!route.source_tier) {
    issues.push(warning("no_tier", `${where} has no source tier recorded.`));
  }
  if (line && line.length > 1) {
    for (const { stop_id } of route.stops) {
      const stop = stops.get(stop_id);
      if (!stop) continue;
      const m = distanceToLineM(stop, line);
      if (m > CONFIRM_M) {
        issues.push(warning("stop_off_line", `Stop "${stop_id}" is ${Math.round(m)} m from the line of ${where.toLowerCase()}.`));
      }
    }
  }
  return issues;
}

/** Ordered Metro Cebu stop pairs with no connection by any route or transfer, whatever the time. */
export function unreachablePairs(network: Network): { pairs: number; unserved: string[] } {
  const scope = new Set(network.stops.filter(inMetroCebu).map((stop) => stop.id));
  const next = new Map<string, Set<string>>();
  const served = new Set<string>();
  const link = (from: string, to: string) => {
    if (!scope.has(from) || !scope.has(to)) return;
    next.set(from, (next.get(from) ?? new Set()).add(to));
  };
  for (const route of network.routes) {
    route.stop_ids.forEach((id, i) => {
      served.add(id);
      if (i === 0) return;
      link(route.stop_ids[i - 1], id);
      if (route.direction === "both_ways") link(id, route.stop_ids[i - 1]);
    });
  }
  for (const transfer of network.transfers) {
    link(transfer.from_stop_id, transfer.to_stop_id);
    link(transfer.to_stop_id, transfer.from_stop_id);
  }
  let pairs = 0;
  for (const origin of scope) {
    const seen = new Set([origin]);
    const queue = [origin];
    for (let i = 0; i < queue.length; i++) {
      for (const to of next.get(queue[i]) ?? []) {
        if (seen.has(to)) continue;
        seen.add(to);
        queue.push(to);
      }
    }
    pairs += scope.size - seen.size;
  }
  return { pairs, unserved: [...scope].filter((id) => !served.has(id)) };
}

/**
 * The Stage 5 checks (Section 3.2). Errors refuse a dataset; warnings are
 * listed for the researcher and don't block it.
 */
export function validateDataset({ stops, routes, transfers, geometry }: DatasetRecords): ValidationReport {
  const byId = new Map(stops.map((stop) => [stop.id, stop]));
  const issues: ValidationIssue[] = [
    ...(stops.length === 0 ? [error("empty", "The dataset has no stops.")] : []),
    ...(routes.length === 0 ? [warning("no_routes", "The dataset has no routes yet, so no trips can be planned.")] : []),
    ...duplicates(stops.map((stop) => stop.id), "Stop"),
    ...duplicates(routes.map((route) => route.id), "Route"),
    ...stops.flatMap(checkStop),
    ...routes.flatMap((route) => checkRoute(route, byId, geometry[route.id])),
    ...transfers.flatMap((transfer) => [
      ...[transfer.from_stop_id, transfer.to_stop_id]
        .filter((id) => !byId.has(id))
        .map((id) => error("missing_stop", `A transfer names stop "${id}", which does not exist.`)),
      ...(transfer.walk_minutes < 0
        ? [error("invalid_time", `Transfer ${transfer.from_stop_id} → ${transfer.to_stop_id} has a negative time.`)]
        : []),
    ]),
  ];
  let unreachable = 0;
  // Without routes, every stop is unserved; the one warning above says enough.
  if (routes.length > 0 && !issues.some((issue) => issue.level === "error")) {
    const network = normalizeNetwork(stops, routes, transfers);
    for (const route of network.routes) {
      if (route.service.kind !== "frequency") continue;
      for (const window of route.service.windows) {
        if (!(window.headway_mins > 0)) issues.push(error("invalid_time", `Route "${route.id}" has a service window without a headway.`));
        if (parseClock(window.start) === parseClock(window.end)) {
          issues.push(error("invalid_time", `Route "${route.id}" has a zero-length service window.`));
        }
      }
    }
    const { pairs, unserved } = unreachablePairs(network);
    unreachable = pairs;
    if (unserved.length > 0) {
      const more = unserved.length > MAX_LISTED ? ` and ${unserved.length - MAX_LISTED} more` : "";
      issues.push(warning("unserved_stop", `${unserved.length} stop(s) are on no route: ${unserved.slice(0, MAX_LISTED).join(", ")}${more}.`));
    }
    if (pairs > 0) issues.push(warning("unreachable_pairs", `${pairs} ordered stop pair(s) in Metro Cebu can't be reached from each other.`));
  }
  return {
    errors: issues.filter((issue) => issue.level === "error"),
    warnings: issues.filter((issue) => issue.level === "warning"),
    summary: {
      stops: stops.length,
      routes: routes.length,
      routes_verified: routes.filter((route) => !route.unverified).length,
      unreachable_pairs: unreachable,
    },
  };
}
