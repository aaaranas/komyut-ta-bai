import { DEVIATION_POLICY, TRAVEL_TIME_POLICY } from "@/core/sensing/policy";
import type { RouteDeviation, SegmentObservation, TimeBin, TravelTimeAggregate } from "@/core/sensing/types";
import { distanceToLineM, haversineKm, nearest } from "@/core/transit/geo";
import { cebuDepartureTime } from "@/core/transit/time";
import type { DepartureTime, Route, Stop } from "@/core/transit/types";

/** One GPS fix. Raw fixes stay on the device; only derived segments are sent. */
export interface TracePoint {
  t: number;
  lat: number;
  lng: number;
  accuracy_m: number;
}

export interface DerivedSegment {
  from_stop_id: string;
  to_stop_id: string;
  minutes: number;
  observed_at: string;
}

export interface TraceQuality {
  points_total: number;
  points_used: number;
  stops_passed: number;
  rejected: string[];
}

/**
 * Drops the first and last stretch of a trip, on the phone, so home and work
 * locations are never part of anything that is derived or sent.
 */
export function trimTrace(points: readonly TracePoint[], trimM: number = TRAVEL_TIME_POLICY.trim_m): TracePoint[] {
  const sorted = [...points].sort((a, b) => a.t - b.t);
  if (sorted.length === 0) return [];
  const first = sorted[0];
  const last = sorted[sorted.length - 1];
  const away = (point: TracePoint, anchor: TracePoint) => haversineKm(point, anchor) * 1000 >= trimM;
  const start = sorted.findIndex((point) => away(point, first));
  const end = sorted.findLastIndex((point) => away(point, last));
  return start === -1 || end < start ? [] : sorted.slice(start, end + 1);
}

interface Passage {
  index: number;
  t: number;
}

/** Times the trace passed each stop: the closest fix of each visit within the radius. */
function passages(order: Stop[], points: TracePoint[]): Passage[] {
  const radiusKm = TRAVEL_TIME_POLICY.stop_radius_m / 1000;
  const found: Passage[] = [];
  order.forEach((stop, index) => {
    let visit: { t: number; km: number } | null = null;
    for (const point of points) {
      const km = haversineKm(point, stop);
      if (km <= radiusKm) {
        if (!visit || km < visit.km) visit = { t: point.t, km };
      } else if (visit) {
        found.push({ index, t: visit.t });
        visit = null;
      }
    }
    if (visit) found.push({ index, t: visit.t });
  });
  return found.sort((a, b) => a.t - b.t);
}

/**
 * Source-appropriate checks for GPS observations: fixes must be accurate,
 * consecutive stop passages must be adjacent on the route (in a direction the
 * route actually runs), and implied speed and duration must be plausible.
 */
export function deriveSegments(
  route: Route,
  order: Stop[],
  points: readonly TracePoint[],
  baselineMinutes: (from: string, to: string) => number | undefined
): { segments: DerivedSegment[]; quality: TraceQuality } {
  const usable = points
    .filter((point) => point.accuracy_m <= TRAVEL_TIME_POLICY.max_accuracy_m)
    .sort((a, b) => a.t - b.t);
  const passed = passages(order, usable);
  const segments: DerivedSegment[] = [];
  const rejected: string[] = [];

  for (let i = 0; i < passed.length - 1; i++) {
    const a = passed[i];
    const b = passed[i + 1];
    const step = b.index - a.index;
    if (step !== 1 && !(step === -1 && route.direction === "both_ways")) continue;
    const from = order[a.index];
    const to = order[b.index];
    const verdict = checkSegment(from, to, (b.t - a.t) / 60_000, baselineMinutes(from.id, to.id));
    if (verdict) {
      rejected.push(`${from.name} → ${to.name}: ${verdict}`);
      continue;
    }
    segments.push({
      from_stop_id: from.id,
      to_stop_id: to.id,
      minutes: (b.t - a.t) / 60_000,
      observed_at: new Date(b.t).toISOString(),
    });
  }

  return {
    segments,
    quality: {
      points_total: points.length,
      points_used: usable.length,
      stops_passed: new Set(passed.map((p) => p.index)).size,
      rejected,
    },
  };
}

/** Returns a rejection reason, or null when the segment is plausible. */
export function checkSegment(
  from: Stop,
  to: Stop,
  minutes: number,
  baseline: number | undefined
): string | null {
  if (!(minutes > 0)) return "non-positive duration";
  const speed = haversineKm(from, to) / (minutes / 60);
  if (speed > TRAVEL_TIME_POLICY.max_speed_kmh) return `implausible speed (${Math.round(speed)} km/h)`;
  if (baseline !== undefined && minutes > baseline * TRAVEL_TIME_POLICY.max_baseline_ratio + 5) {
    return "far slower than any plausible ride (likely a stop or detour)";
  }
  return null;
}

function median(values: number[]): number {
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
}

/** Day type and part of day, in Cebu time. Peaks are 6–9 AM and 4–8 PM. */
export function timeBinOf({ dow, minutes }: DepartureTime): TimeBin {
  const day = ((((dow + Math.floor(minutes / 1440)) % 7) + 7) % 7);
  const hour = Math.floor((((minutes % 1440) + 1440) % 1440) / 60);
  const part = hour < 6 ? "early" : hour < 9 ? "am_peak" : hour < 16 ? "midday" : hour < 20 ? "pm_peak" : "evening";
  return `${day === 0 || day === 6 ? "weekend" : "weekday"}-${part}`;
}

/** Enough rides from enough distinct contributors to replace the baseline (and to be shown). */
export function isSupported(aggregate: Pick<TravelTimeAggregate, "samples" | "contributors">): boolean {
  return (
    aggregate.samples >= TRAVEL_TIME_POLICY.min_samples && aggregate.contributors >= TRAVEL_TIME_POLICY.min_contributors
  );
}

/**
 * Median travel time per segment and time bin, from rides observed before
 * `now`. Medians resist outliers from stops and GPS drift; single rides are
 * never published.
 */
export function aggregateTravelTimes(observations: readonly SegmentObservation[], now: Date): TravelTimeAggregate[] {
  const since = now.getTime() - TRAVEL_TIME_POLICY.window_days * 86_400_000;
  const groups = new Map<string, { bin: TimeBin; items: SegmentObservation[] }>();
  for (const observation of observations) {
    const at = new Date(observation.observed_at);
    if (at.getTime() < since || at.getTime() >= now.getTime()) continue;
    const bin = timeBinOf(cebuDepartureTime(at));
    const key = `${observation.route_id}|${observation.from_stop_id}|${observation.to_stop_id}|${bin}`;
    const group = groups.get(key);
    if (group) group.items.push(observation);
    else groups.set(key, { bin, items: [observation] });
  }
  return [...groups.values()].map(({ bin, items }) => ({
    route_id: items[0].route_id,
    from_stop_id: items[0].from_stop_id,
    to_stop_id: items[0].to_stop_id,
    bin,
    median_mins: median(items.map((o) => o.minutes)),
    samples: items.length,
    contributors: new Set(items.map((o) => o.contributor)).size,
    latest_at: items.map((o) => o.observed_at).sort().at(-1)!,
  }));
}

/**
 * Did this ride leave the mapped line? Worked out on the phone; only the
 * nearest stop and a rounded distance are sent, never the points.
 */
export function detectDeviation(
  line: readonly [number, number][] | undefined,
  order: readonly Stop[],
  points: readonly TracePoint[]
): { near_stop_id: string; max_distance_m: number } | null {
  if (!line || line.length < 2 || order.length === 0) return null;
  let run: { point: TracePoint; m: number }[] = [];
  let worst: { point: TracePoint; m: number } | null = null;
  const consider = () => {
    if (
      run.length >= DEVIATION_POLICY.min_consecutive_fixes &&
      run[run.length - 1].point.t - run[0].point.t >= DEVIATION_POLICY.min_duration_s * 1000
    ) {
      const peak = run.reduce((a, b) => (b.m > a.m ? b : a));
      if (!worst || peak.m > worst.m) worst = peak;
    }
    run = [];
  };
  for (const point of points) {
    if (point.accuracy_m > TRAVEL_TIME_POLICY.max_accuracy_m) continue;
    const m = distanceToLineM(point, line);
    if (m > DEVIATION_POLICY.off_route_m) run.push({ point, m });
    else consider();
  }
  consider();
  const found = worst as { point: TracePoint; m: number } | null;
  if (!found) return null;
  return {
    near_stop_id: nearest(found.point, order, 1)[0].item.id,
    max_distance_m: Math.round(found.m / 50) * 50,
  };
}

/** Routes whose rides repeatedly left the mapped line, for the researcher to re-check in QGIS. */
export function flaggedRoutes(deviations: readonly RouteDeviation[]) {
  const byRoute = new Map<string, RouteDeviation[]>();
  for (const deviation of deviations) byRoute.set(deviation.route_id, [...(byRoute.get(deviation.route_id) ?? []), deviation]);
  return [...byRoute.entries()]
    .map(([route_id, rides]) => ({
      route_id,
      rides: rides.length,
      contributors: new Set(rides.map((ride) => ride.contributor)).size,
      max_distance_m: Math.max(...rides.map((ride) => ride.max_distance_m)),
      near_stop_ids: [...new Set(rides.map((ride) => ride.near_stop_id))],
      latest_at: rides.map((ride) => ride.observed_at).sort().at(-1)!,
    }))
    .filter(
      (route) => route.rides >= DEVIATION_POLICY.flag_rides && route.contributors >= DEVIATION_POLICY.flag_contributors
    );
}
