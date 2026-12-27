"use client";

import maplibregl from "maplibre-gl";
import "maplibre-gl/dist/maplibre-gl.css";
import { useEffect, useRef, useState } from "react";
import BasemapSwitcher from "@/components/map/BasemapSwitcher";
import type { LatLng } from "@/core/transit/geo";
import type { Line } from "@/core/transit/road-line";
import type { DraftPoint } from "@/core/transit/route-draft";
import { useMapTheme } from "@/hooks/useMapTheme";
import { basemapStyle, casingColor, DEFAULT_BASEMAP_ID, MAP_DEFAULT_CENTER, MAP_DEFAULT_ZOOM } from "@/lib/basemaps";
import { addRouteArrowsBetweenStops, setArrowStops } from "@/lib/route-arrows";
import type { StopRecord } from "@/data/schema";

/** Fingers are less exact than the 6 px dots they aim at. */
const TAP_SLOP_PX = 10;
/** Farther out, one pixel is tens of metres and stops overlap, so a tap zooms in instead of pinning. */
const PIN_ZOOM = 14;
const CLOSE_ZOOM = 15.5;

interface Props {
  stops: StopRecord[];
  points: DraftPoint[];
  selected: number | null;
  color: string;
  line: Line;
  /** Where to look next; a new object moves the map again. */
  focus: LatLng | null;
  /** False: straight links, drawn dashed. */
  onRoad: boolean;
  bothWays: boolean;
  onAddStop: (at: LatLng) => void;
  onPickStop: (id: string) => void;
  onTapLine: (at: LatLng) => void;
  onSelect: (index: number) => void;
  onMove: (index: number, to: LatLng) => void;
}

function pointMarker(point: DraftPoint, label: string, color: string, selected: boolean): HTMLElement {
  const element = document.createElement("button");
  element.type = "button";
  element.title = point.kind === "guide" ? "Guide point: drag it onto the right road" : point.name || "New stop";
  element.setAttribute("aria-label", point.kind === "guide" ? "Guide point" : `Stop ${label}: ${point.name || "new stop"}`);
  const ring = selected ? "shadow-[0_0_0_3px_var(--primary)]" : "shadow-[0_0_0_1.5px_var(--foreground)]";
  if (point.kind === "guide") {
    element.className = `size-4 cursor-grab rounded-[3px] border-2 border-white bg-foreground ${ring}`;
  } else {
    element.className = `grid size-7 cursor-grab place-items-center rounded-full border-2 border-white text-xs font-bold text-white ${ring}`;
    element.style.backgroundColor = color;
    element.textContent = label;
  }
  return element;
}

const lineFeature = (coordinates: Line, onRoad: boolean, bothWays: boolean): GeoJSON.Feature => ({
  type: "Feature",
  properties: { road: onRoad, both_ways: bothWays },
  geometry: { type: "LineString", coordinates },
});

/** Tap an existing stop to use it, an empty place for a new stop, or the line to bend it. */
export default function RouteEditorMap(props: Props) {
  const { stops, points, selected, color, line, onRoad, bothWays, focus } = props;
  const container = useRef<HTMLDivElement>(null);
  const theme = useMapTheme();
  const [basemapId, setBasemapId] = useState(DEFAULT_BASEMAP_ID);
  const [map, setMap] = useState<maplibregl.Map | null>(null);
  const camera = useRef<{ center: maplibregl.LngLatLike; zoom: number } | null>(null);
  const first = useRef(points);
  const live = useRef(props);
  useEffect(() => {
    live.current = props;
  });

  useEffect(() => {
    if (!container.current) return;
    const next = new maplibregl.Map({
      container: container.current,
      style: basemapStyle(basemapId, theme),
      ...(camera.current ?? { center: MAP_DEFAULT_CENTER, zoom: MAP_DEFAULT_ZOOM }),
      attributionControl: { compact: true, customAttribution: "Road lines: OSRM, © OpenStreetMap contributors" },
      doubleClickZoom: false,
    });
    if (!camera.current && first.current.length > 1) {
      const bounds = new maplibregl.LngLatBounds();
      for (const point of first.current) bounds.extend([point.lng, point.lat]);
      next.fitBounds(bounds, { padding: 56, maxZoom: 15, duration: 0 });
    }
    next.addControl(new maplibregl.NavigationControl({ showCompass: false }));
    next.addControl(new maplibregl.GeolocateControl({ positionOptions: { enableHighAccuracy: true } }));
    next.on("moveend", () => {
      camera.current = { center: next.getCenter(), zoom: next.getZoom() };
    });
    // Not "load": that waits for every map tile, and pinning should work on a slow connection.
    next.once("style.load", () => {
      next.addSource("draft", { type: "geojson", data: lineFeature([], true, false) });
      next.addSource("stops", { type: "geojson", data: { type: "FeatureCollection", features: [] } });
      next.addLayer({
        id: "draft-casing",
        type: "line",
        source: "draft",
        layout: { "line-cap": "round", "line-join": "round" },
        paint: { "line-color": casingColor(theme), "line-width": 9 },
      });
      for (const road of [true, false]) {
        next.addLayer({
          id: road ? "draft-road" : "draft-straight",
          type: "line",
          source: "draft",
          filter: ["==", ["get", "road"], road],
          layout: { "line-cap": "round", "line-join": "round" },
          paint: { "line-color": live.current.color, "line-width": 5, ...(road ? {} : { "line-dasharray": [1.5, 1.5] }) },
        });
      }
      addRouteArrowsBetweenStops(next, { id: "draft-arrows", source: "draft", markerPx: 28 });
      next.addLayer({
        id: "stops",
        type: "circle",
        source: "stops",
        paint: {
          "circle-radius": ["interpolate", ["linear"], ["zoom"], 10, 3, 14, 6, 17, 9],
          "circle-color": "#ffffff",
          "circle-stroke-color": "#0d2f86",
          "circle-stroke-width": 2.5,
        },
      });
      setMap(next);
    });

    const name = new maplibregl.Popup({ closeButton: false, closeOnClick: false, offset: 10 });
    next.on("mousemove", "stops", (event) => {
      const stop = event.features?.[0];
      if (!stop) return;
      next.getCanvas().style.cursor = "pointer";
      name.setLngLat((stop.geometry as GeoJSON.Point).coordinates as [number, number]).setText(String(stop.properties.name)).addTo(next);
    });
    next.on("mouseleave", "stops", () => {
      next.getCanvas().style.cursor = "";
      name.remove();
    });
    next.on("click", (event) => {
      const at = { lat: event.lngLat.lat, lng: event.lngLat.lng };
      if (next.getZoom() < PIN_ZOOM) {
        next.easeTo({ center: event.lngLat, zoom: CLOSE_ZOOM });
        return;
      }
      const { x, y } = event.point;
      const near = (layer: string) =>
        next.getLayer(layer)
          ? next.queryRenderedFeatures([[x - TAP_SLOP_PX, y - TAP_SLOP_PX], [x + TAP_SLOP_PX, y + TAP_SLOP_PX]], { layers: [layer] })
          : [];
      const distance = (feature: maplibregl.MapGeoJSONFeature) => {
        const p = next.project((feature.geometry as GeoJSON.Point).coordinates as [number, number]);
        return Math.hypot(p.x - x, p.y - y);
      };
      const stop = near("stops").sort((a, b) => distance(a) - distance(b))[0];
      if (stop) live.current.onPickStop(String(stop.properties.id));
      else if (near("draft-road").length > 0) live.current.onTapLine(at);
      else live.current.onAddStop(at);
    });
    return () => {
      setMap(null);
      next.remove();
    };
  }, [basemapId, theme]);

  useEffect(() => {
    if (map && focus) map.easeTo({ center: focus, zoom: Math.max(map.getZoom(), CLOSE_ZOOM) });
  }, [map, focus]);

  useEffect(() => {
    map?.getSource<maplibregl.GeoJSONSource>("stops")?.setData({
      type: "FeatureCollection",
      features: stops.map(({ id, name, lat, lng }) => ({ type: "Feature", properties: { id, name }, geometry: { type: "Point", coordinates: [lng, lat] } })),
    });
  }, [map, stops]);

  useEffect(() => {
    if (!map) return;
    map.getSource<maplibregl.GeoJSONSource>("draft")?.setData(lineFeature(line, onRoad, bothWays));
    for (const id of ["draft-road", "draft-straight"]) map.setPaintProperty(id, "line-color", color);
  }, [map, line, onRoad, bothWays, color]);

  useEffect(() => {
    if (map) setArrowStops(map, "draft-arrows", line, points.filter((point) => point.kind === "stop"), bothWays);
  }, [map, line, points, bothWays]);

  useEffect(() => {
    if (!map) return;
    let number = 0;
    const markers = points.map((point, index) => {
      const label = point.kind === "stop" ? String(++number) : "";
      const element = pointMarker(point, label, color, index === selected);
      element.addEventListener("click", (event) => {
        event.stopPropagation(); // otherwise the map underneath adds a stop
        live.current.onSelect(index);
      });
      const marker = new maplibregl.Marker({ element, draggable: true }).setLngLat([point.lng, point.lat]).addTo(map);
      marker.on("dragend", () => {
        const { lat, lng } = marker.getLngLat();
        live.current.onMove(index, { lat, lng });
      });
      return marker;
    });
    return () => markers.forEach((marker) => marker.remove());
  }, [map, points, selected, color]);

  return (
    <div className="relative h-full w-full">
      <div ref={container} className="h-full w-full" role="region" aria-label="Map for pinning stops" />
      <BasemapSwitcher value={basemapId} onChange={setBasemapId} />
    </div>
  );
}
