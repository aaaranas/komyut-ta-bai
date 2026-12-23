import type maplibregl from "maplibre-gl";

/**
 * Google's current-traffic map, through the Map Tiles API (createSession →
 * 2dtiles → viewport). Display only: the tiles are drawn as they arrive and
 * never stored, read, or used by the planner, as Google's terms require.
 *
 * The key is public by nature, since the browser sends it with each tile.
 * Restrict it to this site and to the Map Tiles API in Google Cloud.
 */
const KEY = process.env.NEXT_PUBLIC_GOOGLE_MAPS_KEY ?? "";
const HOST = "https://tile.googleapis.com";
const RENEW_BEFORE_MS = 60_000;

export const TRAFFIC_BASEMAP = { id: "traffic", label: "Traffic" };
export const trafficAvailable = KEY !== "";
/** How often an open map asks for newer tiles. */
export const TRAFFIC_REFRESH_MS = 5 * 60_000;

export interface TrafficSession {
  token: string;
  /** Milliseconds since the epoch. */
  expires_at: number;
}

export interface Viewport {
  zoom: number;
  north: number;
  south: number;
  east: number;
  west: number;
}

export async function createTrafficSession(key = KEY, request: typeof fetch = fetch): Promise<TrafficSession> {
  const response = await request(`${HOST}/v1/createSession?key=${encodeURIComponent(key)}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      mapType: "roadmap",
      language: "en-US",
      region: "PH",
      layerTypes: ["layerTraffic"],
      scale: "scaleFactor2x",
      highDpi: true,
    }),
  });
  if (!response.ok) throw new Error(`Google Map Tiles responded ${response.status}`);
  const body = (await response.json()) as { session: string; expiry: string };
  return { token: body.session, expires_at: Number(body.expiry) * 1000 };
}

let current: TrafficSession | null = null;

/** Reuses one session until shortly before it expires. */
export async function trafficSession(): Promise<TrafficSession> {
  if (!current || current.expires_at - Date.now() < RENEW_BEFORE_MS) current = await createTrafficSession();
  return current;
}

export const trafficTiles = ({ token }: TrafficSession, key = KEY): string[] => [
  `${HOST}/v1/2dtiles/{z}/{x}/{y}?session=${encodeURIComponent(token)}&key=${encodeURIComponent(key)}`,
];

export function trafficStyle(session: TrafficSession): maplibregl.StyleSpecification {
  return {
    version: 8,
    sources: { basemap: { type: "raster", tiles: trafficTiles(session), tileSize: 256, maxzoom: 22 } },
    layers: [{ id: "basemap", type: "raster", source: "basemap" }],
  };
}

export function copyrightUrl({ token }: TrafficSession, view: Viewport, key = KEY): string {
  const params = new URLSearchParams({ session: token, key, zoom: String(Math.max(0, Math.min(22, Math.round(view.zoom)))) });
  for (const side of ["north", "south", "east", "west"] as const) params.set(side, String(view[side]));
  return `${HOST}/tile/v1/viewport?${params}`;
}

/** The data credit Google requires for the area on screen. */
export async function trafficCopyright(session: TrafficSession, view: Viewport): Promise<string> {
  const response = await fetch(copyrightUrl(session, view));
  if (!response.ok) return "";
  return ((await response.json()) as { copyright?: string }).copyright ?? "";
}
