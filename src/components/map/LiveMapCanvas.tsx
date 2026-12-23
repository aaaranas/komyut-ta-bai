"use client";

import maplibregl from "maplibre-gl";
import "maplibre-gl/dist/maplibre-gl.css";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import BasemapSwitcher from "@/components/map/BasemapSwitcher";
import type { Mode } from "@/core/transit/types";
import { useMapTheme } from "@/hooks/useMapTheme";
import { DEFAULT_BASEMAP_ID, MAP_DEFAULT_CENTER, MAP_DEFAULT_ZOOM, basemapStyle } from "@/lib/basemaps";
import { dotMarker, plateMarker } from "@/lib/map-markers";

export interface MapLine {
  id: string;
  mode: Mode;
  color: string;
  /** Follows a traced road line rather than straight stop-to-stop links. */
  traced: boolean;
  coordinates: [number, number][];
}

export interface LiveMarker {
  id: string;
  kind: "verified" | "pending" | "vehicle";
  lng: number;
  lat: number;
  color: string;
  label?: string;
  title: string;
  text: string;
  href?: string;
}

function popup(marker: LiveMarker, open: (href: string) => void): HTMLElement {
  const root = document.createElement("div");
  const title = document.createElement("strong");
  title.textContent = marker.title;
  const text = document.createElement("div");
  text.className = "map-popup-sub";
  text.textContent = marker.text;
  root.append(title, text);
  const { href } = marker;
  if (href) {
    const link = document.createElement("a");
    link.href = href;
    link.onclick = (event) => {
      event.preventDefault();
      open(href);
    };
    link.textContent = "Details";
    link.style.textDecoration = "underline";
    root.append(link);
  }
  return root;
}

export default function LiveMapCanvas({
  lines,
  stops,
  markers,
  hidden,
}: {
  lines: MapLine[];
  stops: { lng: number; lat: number; name: string }[];
  markers: LiveMarker[];
  hidden: Mode[];
}) {
  const container = useRef<HTMLDivElement>(null);
  const [map, setMap] = useState<maplibregl.Map | null>(null);
  const [basemapId, setBasemapId] = useState(DEFAULT_BASEMAP_ID);
  const theme = useMapTheme();
  const router = useRouter();

  useEffect(() => {
    if (!container.current) return;
    const next = new maplibregl.Map({
      container: container.current,
      style: basemapStyle(basemapId, theme),
      center: MAP_DEFAULT_CENTER,
      zoom: MAP_DEFAULT_ZOOM,
      attributionControl: { compact: true },
    });
    next.addControl(new maplibregl.NavigationControl({ showCompass: false }));
    // Centers on the rider only when they tap it; the position stays on the phone.
    next.addControl(new maplibregl.GeolocateControl({ positionOptions: { enableHighAccuracy: true } }));
    next.on("load", () => {
      next.addSource("routes", {
        type: "geojson",
        data: {
          type: "FeatureCollection",
          features: lines.map(({ coordinates, ...properties }) => ({
            type: "Feature",
            properties,
            geometry: { type: "LineString", coordinates },
          })),
        },
      });
      for (const traced of [false, true]) {
        next.addLayer({
          id: traced ? "routes-traced" : "routes-linked",
          type: "line",
          source: "routes",
          filter: ["==", ["get", "traced"], traced],
          layout: { "line-cap": "round", "line-join": "round" },
          paint: {
            "line-color": ["get", "color"],
            "line-width": traced ? 3.5 : 2,
            "line-opacity": traced ? 0.9 : 0.55,
            ...(traced ? {} : { "line-dasharray": [2, 2] }),
          },
        });
      }
      next.addSource("stops", {
        type: "geojson",
        data: {
          type: "FeatureCollection",
          features: stops.map(({ lng, lat, name }) => ({
            type: "Feature",
            properties: { name },
            geometry: { type: "Point", coordinates: [lng, lat] },
          })),
        },
      });
      next.addLayer({
        id: "stops",
        type: "circle",
        source: "stops",
        minzoom: 12,
        paint: { "circle-radius": 4, "circle-color": "#ffffff", "circle-stroke-color": "#16181d", "circle-stroke-width": 1.5 },
      });
      next.on("click", "stops", (event) => {
        const name = event.features?.[0]?.properties.name;
        if (name) new maplibregl.Popup({ offset: 8 }).setLngLat(event.lngLat).setText(name).addTo(next);
      });
      setMap(next);
    });
    return () => {
      setMap(null);
      next.remove();
    };
  }, [lines, stops, basemapId, theme]);

  useEffect(() => {
    if (!map) return;
    for (const traced of [false, true]) {
      map.setFilter(traced ? "routes-traced" : "routes-linked", [
        "all",
        ["==", ["get", "traced"], traced],
        ["!", ["in", ["get", "mode"], ["literal", hidden]]],
      ]);
    }
  }, [map, hidden]);

  useEffect(() => {
    if (!map) return;
    const atPlace = new Map<string, number>();
    const placed = markers.map((marker) => {
      // Markers at one stop sit side by side instead of hiding each other.
      const place = `${marker.lng},${marker.lat}`;
      const before = atPlace.get(place) ?? 0;
      atPlace.set(place, before + 1);
      const element =
        marker.kind === "vehicle"
          ? plateMarker(marker.label ?? "", marker.color)
          : dotMarker(marker.color, marker.kind === "verified" ? 22 : 20, marker.kind === "verified");
      if (marker.kind === "pending") element.style.borderStyle = "dashed";
      element.setAttribute("aria-label", `${marker.title}. ${marker.text}`);
      element.style.cursor = "pointer";
      return new maplibregl.Marker({ element, offset: [before * 24, 0] })
        .setLngLat([marker.lng, marker.lat])
        .setPopup(new maplibregl.Popup({ offset: 14 }).setDOMContent(popup(marker, router.push)))
        .addTo(map);
    });
    return () => placed.forEach((marker) => marker.remove());
  }, [map, markers, router]);

  return (
    <div className="relative h-full w-full">
      <div ref={container} className="h-full w-full" role="region" aria-label="Live map of Metro Cebu transit" />
      <BasemapSwitcher value={basemapId} onChange={setBasemapId} />
    </div>
  );
}
