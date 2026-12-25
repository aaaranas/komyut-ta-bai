import type { LatLng } from "@/core/transit/geo";
import { MAX_ROAD_POINTS, osrmUrl, parseOsrm, type RoadLine } from "@/core/transit/road-line";
import { HttpError } from "@/server/http";

/**
 * OSRM's public server, built on OpenStreetMap roads. It allows light use only
 * (about one request a second), which fits one researcher drawing routes. Set
 * KOMYUT_ROAD_ROUTER_URL to use another OSRM server.
 */
const PUBLIC_OSRM = "https://router.project-osrm.org";
const TIMEOUT_MS = 12_000;

/** The road through the points, in order. Only the points' coordinates are sent. */
export async function roadLine(points: readonly LatLng[], doFetch: typeof fetch = fetch): Promise<RoadLine> {
  if (points.length < 2) throw new HttpError(400, "Add at least two points.");
  if (points.length > MAX_ROAD_POINTS) throw new HttpError(400, `A route can have at most ${MAX_ROAD_POINTS} stops and guide points.`);
  let line: RoadLine | null;
  try {
    const response = await doFetch(osrmUrl(process.env.KOMYUT_ROAD_ROUTER_URL || PUBLIC_OSRM, points), {
      signal: AbortSignal.timeout(TIMEOUT_MS),
      headers: { accept: "application/json" },
      cache: "no-store",
    });
    // OSRM answers 400 with a code when no road joins the points.
    if (!response.ok && response.status !== 400) throw new Error(`status ${response.status}`);
    line = parseOsrm(await response.json(), points.length);
  } catch (error) {
    console.warn("Road service unavailable:", error instanceof Error ? error.message : error);
    throw new HttpError(502, "The road service isn't answering. Your stops are kept; try again in a minute.");
  }
  if (!line) throw new HttpError(422, "No road joins these points. Move the last point closer to a road.");
  return line;
}
