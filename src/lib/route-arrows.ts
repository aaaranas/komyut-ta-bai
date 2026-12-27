import type maplibregl from "maplibre-gl";
import type { LatLng } from "@/core/transit/geo";
import { arrowPoints } from "@/core/transit/along-line";
import type { Line } from "@/core/transit/road-line";

/** Drawn at twice its size on the map, so it stays sharp on phones. */
const HEIGHT = 24;
const ONE_WAY = "arrow-one-way";
const BOTH_WAYS = "arrow-both-ways";

/** Arrowheads along a horizontal line, which the map turns to follow the route. */
function draw(width: number, heads: [tip: number, tail: number][]): ImageData {
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = HEIGHT;
  const context = canvas.getContext("2d")!;
  context.lineJoin = "round";
  for (const [tip, tail] of heads) {
    context.beginPath();
    context.moveTo(tip, HEIGHT / 2);
    context.lineTo(tail, 4);
    context.lineTo(tail + (tip - tail) * 0.25, HEIGHT / 2);
    context.lineTo(tail, HEIGHT - 4);
    context.closePath();
    context.lineWidth = 4;
    context.strokeStyle = "#16181d";
    context.stroke();
    context.fillStyle = "#ffffff";
    context.fill();
  }
  return context.getImageData(0, 0, width, HEIGHT);
}

function addImages(map: maplibregl.Map): void {
  if (!map.hasImage(ONE_WAY)) map.addImage(ONE_WAY, draw(32, [[29, 4]]), { pixelRatio: 2 });
  if (!map.hasImage(BOTH_WAYS)) map.addImage(BOTH_WAYS, draw(64, [[3, 27], [61, 37]]), { pixelRatio: 2 });
}

/** From here on, stops are far enough apart for arrows all along the line. */
const CLOSE_ZOOM = 13;

/** Shared by both kinds of arrow layer. */
const ICON = {
  // Otherwise the map turns arrows that would look upside down.
  "icon-keep-upright": false,
  "icon-rotation-alignment": "map",
  "icon-allow-overlap": true,
  "icon-ignore-placement": true,
} as const;

/**
 * Arrows along the lines of a source, in the order their points are listed.
 * Every map that draws a route calls this, so a new route needs nothing extra.
 * Lines whose `both_ways` property is true get an arrow each way. Where the
 * map also draws the route's stops, use `addRouteArrowsBetweenStops`.
 */
export function addRouteArrows(
  map: maplibregl.Map,
  { id, source, offset = 0, opacity = 1, minzoom = 0 }: {
    id: string;
    source: string;
    /** Matches the line's own `line-offset`, in pixels. */
    offset?: number;
    opacity?: number;
    minzoom?: number;
  }
): void {
  addImages(map);
  const bothWays: maplibregl.ExpressionSpecification = ["==", ["get", "both_ways"], true];
  map.addLayer({
    id,
    type: "symbol",
    source,
    minzoom,
    layout: {
      ...ICON,
      "symbol-placement": "line",
      "symbol-spacing": 56,
      "icon-image": ["case", bothWays, BOTH_WAYS, ONE_WAY],
      "icon-size": ["interpolate", ["linear"], ["zoom"], 11, 0.7, 14, 1],
      "icon-offset": ["case", bothWays, ["literal", [0, 0]], ["literal", [0, offset]]],
    },
    paint: { "icon-opacity": opacity },
  });
}

/** Arrows between stops while zoomed out, so the stop markers don't cover them, then all along the line. */
export function addRouteArrowsBetweenStops(
  map: maplibregl.Map,
  { id, source, markerPx }: { id: string; source: string; /** How wide the stop markers are. */ markerPx: number }
): void {
  addRouteArrows(map, { id, source, minzoom: CLOSE_ZOOM });
  map.addSource(`${id}-between`, { type: "geojson", data: { type: "FeatureCollection", features: [] } });
  // At this latitude a pixel is about 75 m at zoom 10 and half that at each level after.
  // The two-way arrow is twice as long.
  const fits = (zoom: number): maplibregl.ExpressionSpecification => [
    "case",
    [">=", ["get", "gap_m"], ["*", ["case", ["==", ["get", "both_ways"], true], 2, 1], (markerPx + 10) * 75 * 2 ** (10 - zoom)]],
    1,
    0,
  ];
  const steps = Array.from({ length: 4 * (CLOSE_ZOOM - 9) }, (_, i) => 9 + (i + 1) / 4);
  map.addLayer({
    id: `${id}-between`,
    type: "symbol",
    source: `${id}-between`,
    maxzoom: CLOSE_ZOOM,
    layout: {
      ...ICON,
      "icon-image": ["case", ["==", ["get", "both_ways"], true], BOTH_WAYS, ONE_WAY],
      "icon-size": 0.7,
      "icon-rotate": ["-", ["get", "bearing"], 90],
    },
    // Opacity rather than a filter, which would only follow whole zoom levels.
    paint: { "icon-opacity": ["step", ["zoom"], fits(9), ...steps.flatMap((zoom) => [zoom, fits(zoom)])] as maplibregl.ExpressionSpecification },
  });
}

/** Places the arrows of `addRouteArrowsBetweenStops`; call again when the route changes. */
export function setArrowStops(map: maplibregl.Map, id: string, line: Line, stops: readonly LatLng[], bothWays: boolean): void {
  map.getSource<maplibregl.GeoJSONSource>(`${id}-between`)?.setData({
    type: "FeatureCollection",
    features: arrowPoints(line, stops).map(({ lat, lng, bearing, gap_m }) => ({
      type: "Feature",
      properties: { bearing, gap_m, both_ways: bothWays },
      geometry: { type: "Point", coordinates: [lng, lat] },
    })),
  });
}
