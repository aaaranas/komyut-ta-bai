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

/** Longer gaps between stops get about one arrow per this many metres. */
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

/** At least one arrow between each pair of consecutive stops, evenly spaced, following the line in travel order. */
export function arrowPoints(line: Line, stops: readonly LatLng[]): ArrowPoint[] {
  if (line.length < 2) return [];
  const along = [0];
  for (let i = 1; i < line.length; i++) {
    along.push(along[i - 1] + haversineKm({ lng: line[i - 1][0], lat: line[i - 1][1] }, { lng: line[i][0], lat: line[i][1] }) * 1000);
  }
  let from = 0;
  const positions = stops.map((stop) => {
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
  return positions.slice(1).flatMap((end, i) => {
    const gap = end - positions[i];
    if (gap <= 0) return [];
    const count = Math.max(1, Math.round(gap / SPACING_M));
    const gap_m = gap / count;
    return Array.from({ length: count }, (_, n) => arrowAt(line, along, positions[i] + (n + 0.5) * gap_m, gap_m));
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
