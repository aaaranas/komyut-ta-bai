import { METRO_CEBU_BBOX } from "@/core/transit/scope";
import type maplibregl from "maplibre-gl";

export type MapTheme = "light" | "dark";

/**
 * Selectable basemaps, all keyless. The default is OpenStreetMap's raster
 * tiles; OpenFreeMap's muted vector style follows the app theme.
 */
export interface Basemap {
  id: string;
  label: string;
  style: (theme: MapTheme) => string | maplibregl.StyleSpecification;
}

function raster(tiles: string[], attribution: string, maxzoom: number): maplibregl.StyleSpecification {
  return {
    version: 8,
    sources: { basemap: { type: "raster", tiles, tileSize: 256, attribution, maxzoom } },
    layers: [{ id: "basemap", type: "raster", source: "basemap" }],
  };
}

export const BASEMAPS: Basemap[] = [
  {
    id: "minimal",
    label: "Simple",
    style: (theme) => `https://tiles.openfreemap.org/styles/${theme === "dark" ? "dark" : "positron"}`,
  },
  {
    id: "streets",
    label: "Streets",
    style: () => raster(["https://tile.openstreetmap.org/{z}/{x}/{y}.png"], "© OpenStreetMap contributors", 19),
  },
  {
    id: "satellite",
    label: "Satellite",
    style: () =>
      raster(
        ["https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}"],
        "Imagery © Esri, Maxar, Earthstar Geographics",
        19
      ),
  },
];

export const DEFAULT_BASEMAP_ID = "streets";

const { minLat, maxLat, minLng, maxLng } = METRO_CEBU_BBOX;

/** Metro Cebu, [[west, south], [east, north]]: the view when there is nothing else to fit. */
export const METRO_CEBU_BOUNDS: [[number, number], [number, number]] = [
  [minLng, minLat],
  [maxLng, maxLat],
];

/** Cebu City and Mandaue, where most routes run: the view before fitting to content. */
export const MAP_DEFAULT_CENTER: [number, number] = [123.905, 10.315];
export const MAP_DEFAULT_ZOOM = 11;

/** The map style for a basemap id in the given theme. */
export function basemapStyle(id: string, theme: MapTheme): string | maplibregl.StyleSpecification {
  return (BASEMAPS.find((basemap) => basemap.id === id) ?? BASEMAPS[0]).style(theme);
}

/** Casing color drawn under route lines so they read on either theme. */
export function casingColor(theme: MapTheme): string {
  return theme === "dark" ? "#121417" : "#ffffff";
}
