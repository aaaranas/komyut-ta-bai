import { distanceToLineM, haversineKm, type LatLng } from "@/core/transit/geo";

export type Line = [number, number][];

/** The road between two consecutive points of a route being drawn. */
export interface RoadLeg {
  line: Line;
  km: number;
  /** Driving time without traffic or stops; a reference, not a travel time estimate. */
  car_minutes: number;
}

export interface RoadLine {
  legs: RoadLeg[];
  /** How far each point is from the road it was matched to, in metres. */
  off_road_m: number[];
  /** The street each point was matched to; empty when the map has no name for it. */
  streets: string[];
}

/** Most points one road request may carry; public OSRM servers accept 100. */
export const MAX_ROAD_POINTS = 100;
/** A leg this many times longer than the straight line usually means a stop is on the wrong side of the road. */
export const DETOUR_RATIO = 2.5;
/** Shorter detours, such as a block around one-way streets, are normal. */
const DETOUR_MIN_EXTRA_KM = 0.4;

/** An OSRM route request through every point, in order. Coordinates only; nothing about the user is sent. */
export function osrmUrl(base: string, points: readonly LatLng[]): string {
  const path = points.map((p) => `${p.lng.toFixed(6)},${p.lat.toFixed(6)}`).join(";");
  return `${base.replace(/\/+$/, "")}/route/v1/driving/${path}?overview=false&steps=true&geometries=geojson`;
}

const isPair = (value: unknown): value is [number, number] =>
  Array.isArray(value) && Number.isFinite(value[0]) && Number.isFinite(value[1]);

/** Drops points that repeat the one before them. */
export function joinLines(lines: readonly Line[]): Line {
  const joined: Line = [];
  for (const [lng, lat] of lines.flat()) {
    const last = joined.at(-1);
    if (!last || last[0] !== lng || last[1] !== lat) joined.push([lng, lat]);
  }
  return joined;
}

interface OsrmReply {
  code?: string;
  waypoints?: { distance?: number; name?: string }[];
  routes?: { legs?: { distance?: number; duration?: number; steps?: { geometry?: { coordinates?: unknown[] } }[] }[] }[];
}

/** Reads an OSRM reply. Null when no road joins the points; throws on a reply that isn't OSRM's. */
export function parseOsrm(raw: unknown, points: number): RoadLine | null {
  const reply = raw as OsrmReply | null;
  if (reply?.code === "NoRoute" || reply?.code === "NoSegment") return null;
  const legs = reply?.routes?.[0]?.legs;
  if (reply?.code !== "Ok" || !legs || legs.length !== points - 1 || reply.waypoints?.length !== points) {
    throw new Error(`Unexpected road service reply (${String(reply?.code ?? "no code")})`);
  }
  return {
    legs: legs.map((leg) => ({
      line: joinLines([(leg.steps ?? []).flatMap((step) => (step.geometry?.coordinates ?? []).filter(isPair).map(([lng, lat]) => [lng, lat] as [number, number]))]),
      km: (leg.distance ?? 0) / 1000,
      car_minutes: (leg.duration ?? 0) / 60,
    })),
    off_road_m: reply.waypoints.map((point) => Math.round(point.distance ?? 0)),
    streets: reply.waypoints.map((point) => (typeof point.name === "string" ? point.name.trim() : "")),
  };
}

export function isDetour(leg: RoadLeg, from: LatLng, to: LatLng): boolean {
  const straight = haversineKm(from, to);
  return leg.km - straight > DETOUR_MIN_EXTRA_KM && leg.km > straight * DETOUR_RATIO;
}

/** Index of the leg nearest a tapped position, so a guide point goes between the right two points. */
export function nearestLeg(legs: readonly RoadLeg[], at: LatLng): number {
  let best = 0;
  let bestM = Infinity;
  legs.forEach((leg, i) => {
    const m = distanceToLineM(at, leg.line);
    if (m < bestM) [best, bestM] = [i, m];
  });
  return best;
}
