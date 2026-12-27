import { haversineKm, type LatLng } from "@/core/transit/geo";
import type { Line } from "@/core/transit/road-line";

/** A place for a direction arrow, on the line between two stops. */
export interface ArrowPoint extends LatLng {
  /** Travel direction in degrees clockwise from north. */
  bearing: number;
  /** Metres of line this arrow has to itself; it is hidden until that is wide enough on screen. */
  gap_m: number;
}

/** A line that passes the same place twice is matched to the first pass this close to the best one. */
const SAME_PLACE_M = 20;

/** Arrows in long gaps between stops are at least half this far apart. */
const SPACING_M = 1200;

const KM_PER_DEGREE = 111.195;

/** The nearest point to `stop` on one segment: how far along it, from 0 to 1, and metres away. */
function nearestOn([ax, ay]: Line[number], [bx, by]: Line[number], stop: LatLng): { t: number; m: number } {
  const k = Math.cos((stop.lat * Math.PI) / 180);
  const [ux, uy] = [(bx - ax) * k, by - ay];
  const [px, py] = [(stop.lng - ax) * k, stop.lat - ay];
  const length2 = ux * ux + uy * uy;
  const t = length2 === 0 ? 0 : Math.min(1, Math.max(0, (px * ux + py * uy) / length2));
  return { t, m: Math.hypot(px - t * ux, py - t * uy) * KM_PER_DEGREE * 1000 };
}

/** Metres from the start of the line to each of its points. */
function distancesAlong(line: Line): number[] {
  const along = [0];
  for (let i = 1; i < line.length; i++) {
    along.push(along[i - 1] + haversineKm({ lng: line[i - 1][0], lat: line[i - 1][1] }, { lng: line[i][0], lat: line[i][1] }) * 1000);
  }
  return along;
}

/** How far along the line each stop is, in travel order. */
function stopPositions(line: Line, along: number[], stops: readonly LatLng[]): number[] {
  let from = 0;
  return stops.map((stop) => {
    const matches = line.slice(1).flatMap((end, i) => {
      const { t, m } = nearestOn(line[i], end, stop);
      const at = along[i] + t * (along[i + 1] - along[i]);
      return at >= from ? [{ at, m }] : [];
    });
    if (matches.length === 0) return from;
    const limit = Math.min(...matches.map(({ m }) => m)) + SAME_PLACE_M;
    let pick = matches.findIndex(({ m }) => m <= limit);
    while (pick + 1 < matches.length && matches[pick + 1].m < matches[pick].m) pick++;
    from = matches[pick].at;
    return from;
  });
}

/**
 * Arrows between each pair of consecutive stops, in travel order. The first
 * sits halfway; in a long gap, more fill the halves, then the quarters, each
 * with less room to itself, so they appear step by step as the map zooms in.
 */
export function arrowPoints(line: Line, stops: readonly LatLng[]): ArrowPoint[] {
  if (line.length < 2) return [];
  const along = distancesAlong(line);
  const positions = stopPositions(line, along, stops);
  return positions.slice(1).flatMap((end, i) => {
    const gap = end - positions[i];
    if (gap <= 0) return [];
    const levels = 1 + Math.max(0, Math.floor(Math.log2(gap / SPACING_M)));
    return Array.from({ length: levels }, (_, level) => 2 ** level).flatMap((parts) =>
      Array.from({ length: parts }, (_, n) => arrowAt(line, along, positions[i] + ((n + 0.5) * gap) / parts, gap / parts))
    );
  });
}

function arrowAt(line: Line, along: number[], middle: number, gap_m: number): ArrowPoint {
  const next = Math.max(1, along.findIndex((at) => at > middle));
  const [ax, ay] = line[next - 1];
  const [bx, by] = line[next];
  const t = (middle - along[next - 1]) / (along[next] - along[next - 1]);
  const lat = ay + t * (by - ay);
  const bearing = (Math.atan2((bx - ax) * Math.cos((lat * Math.PI) / 180), by - ay) * 180) / Math.PI;
  return { lat, lng: ax + t * (bx - ax), bearing: (bearing + 360) % 360, gap_m };
}

/**
 * The part of a route's road line between boarding and getting off. A ride
 * against the listed order (a route that runs both ways) gets it reversed.
 * Null when the ride isn't a run of the route's stops.
 */
export function rideLine(line: Line, routeStops: readonly (LatLng & { id: string })[], ridden: readonly string[]): Line | null {
  if (line.length < 2 || ridden.length < 2) return null;
  const startOf = (ids: readonly string[]) => routeStops.findIndex((_, i) => ids.every((id, n) => routeStops[i + n]?.id === id));
  const forward = startOf(ridden);
  const start = forward >= 0 ? forward : startOf([...ridden].reverse());
  if (start < 0) return null;
  const along = distancesAlong(line);
  const positions = stopPositions(line, along, routeStops);
  const [from, to] = [positions[start], positions[start + ridden.length - 1]];
  if (to <= from) return null;
  const part = [pointAt(line, along, from), ...line.filter((_, i) => along[i] > from && along[i] < to), pointAt(line, along, to)];
  return forward >= 0 ? part : part.reverse();
}

/** The point `at` metres along the line. */
function pointAt(line: Line, along: number[], at: number): Line[number] {
  const next = Math.max(1, along.findIndex((m) => m >= at));
  const [ax, ay] = line[next - 1];
  const [bx, by] = line[next];
  const length = along[next] - along[next - 1];
  const t = length === 0 ? 0 : Math.min(1, (at - along[next - 1]) / length);
  return [ax + t * (bx - ax), ay + t * (by - ay)];
}
