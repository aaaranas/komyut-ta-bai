"use client";

import maplibregl from "maplibre-gl";
import "maplibre-gl/dist/maplibre-gl.css";
import { useEffect, useRef } from "react";
import { useConditions } from "@/components/providers/ConditionsProvider";
import type { Itinerary } from "@/core/planner";
import { getStop } from "@/core/transit/catalog";
import type { Stop } from "@/core/transit/types";
import { useMapTheme } from "@/hooks/useMapTheme";
import { casingColor, DEFAULT_BASEMAP_ID, basemapStyle } from "@/lib/basemaps";
import { dotMarker, endpointMarker } from "@/lib/map-markers";
import { addRouteArrows } from "@/lib/route-arrows";
import { CATEGORY_CONFIG, MODE_CONFIG } from "@/lib/presentation";
import { partialLine } from "@/lib/partial-line";
import { cn } from "@/lib/utils";

function popupHtml(title: string, subtitle: string): string {
  const escape = (text: string) =>
    text.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
  return `<strong>${escape(title)}</strong><br/><span class="map-popup-sub">${escape(subtitle)}</span>`;
}

const DRAW_MS = 1300;

/** Each leg drawn through the stops it actually visits, plus events on the trip. */
export default function JourneyMap({
  itinerary,
  eventIds = itinerary.event_ids,
  className,
}: {
  itinerary: Itinerary;
  /** Events to mark: those on this trip plus any that blocked the usual one. */
  eventIds?: string[];
  className?: string;
}) {
  const containerRef = useRef<HTMLDivElement>(null);
  const { eventsById } = useConditions();
  const theme = useMapTheme();
  // Serialized so the map only rebuilds when this trip's events change,
  // not on every conditions poll.
  const eventMarkers = JSON.stringify(
    eventIds.flatMap((id) => {
      const event = eventsById.get(id);
      const stop = event ? getStop(event.stop_id) : undefined;
      if (!event || !stop) return [];
      const config = CATEGORY_CONFIG[event.category];
      return [{ lng: stop.lng, lat: stop.lat, color: config.hex, label: config.label, place: stop.name }];
    })
  );

  useEffect(() => {
    if (!containerRef.current || itinerary.legs.length === 0) return;
    const map = new maplibregl.Map({
      container: containerRef.current,
      style: basemapStyle(DEFAULT_BASEMAP_ID, theme),
      attributionControl: { compact: true },
    });
    map.addControl(new maplibregl.NavigationControl({ showCompass: false }), "top-right");
    const bounds = new maplibregl.LngLatBounds();
    const markers: maplibregl.Marker[] = [];
    let frame = 0;

    // Not "load": that waits for every map tile, and the trip should show on a slow connection.
    map.once("style.load", () => {
      const paths: [number, number][][] = [];
      itinerary.legs.forEach((leg, index) => {
        const path: Stop[] =
          leg.kind === "ride"
            ? leg.stop_ids.map((id) => getStop(id)).filter((s): s is Stop => !!s)
            : [leg.from, leg.to];
        const coordinates = path.map((stop): [number, number] => [stop.lng, stop.lat]);
        coordinates.forEach((coordinate) => bounds.extend(coordinate));
        paths.push(coordinates);
        const isWalk = leg.kind === "walk";
        map.addSource(`leg-${index}`, {
          type: "geojson",
          data: { type: "Feature", properties: {}, geometry: { type: "LineString", coordinates } },
        });
        if (!isWalk) {
          map.addLayer({
            id: `leg-${index}-casing`,
            type: "line",
            source: `leg-${index}`,
            layout: { "line-cap": "round", "line-join": "round" },
            paint: { "line-color": casingColor(theme), "line-width": 8.5 },
          });
        }
        map.addLayer({
          id: `leg-${index}`,
          type: "line",
          source: `leg-${index}`,
          layout: { "line-cap": "round", "line-join": "round" },
          paint: {
            "line-color": isWalk ? MODE_CONFIG.walk.hex : MODE_CONFIG[leg.route.mode].hex,
            "line-width": isWalk ? 3 : 5,
            ...(isWalk ? { "line-dasharray": [0.5, 1.8] } : {}),
          },
        });
        if (!isWalk) addRouteArrows(map, { id: `leg-${index}-arrows`, source: `leg-${index}` });
      });

      const origin = itinerary.legs[0].from;
      const destination = itinerary.legs[itinerary.legs.length - 1].to;
      // Transfer points between legs, then the two ends on top.
      for (const leg of itinerary.legs.slice(1)) {
        markers.push(
          new maplibregl.Marker({ element: dotMarker("var(--foreground)", 12, false) })
            .setLngLat([leg.from.lng, leg.from.lat])
            .setPopup(new maplibregl.Popup({ offset: 10 }).setHTML(popupHtml(leg.from.name, leg.from.municipality)))
            .addTo(map)
        );
      }
      markers.push(
        new maplibregl.Marker({ element: endpointMarker("origin") })
          .setLngLat([origin.lng, origin.lat])
          .setPopup(new maplibregl.Popup({ offset: 12 }).setHTML(popupHtml(origin.name, origin.municipality)))
          .addTo(map),
        new maplibregl.Marker({ element: endpointMarker("destination") })
          .setLngLat([destination.lng, destination.lat])
          .setPopup(new maplibregl.Popup({ offset: 12 }).setHTML(popupHtml(destination.name, destination.municipality)))
          .addTo(map)
      );

      const events: { lng: number; lat: number; color: string; label: string; place: string }[] =
        JSON.parse(eventMarkers);
      for (const event of events) {
        markers.push(
          new maplibregl.Marker({ element: dotMarker(event.color, 18) })
            .setLngLat([event.lng, event.lat])
            .setPopup(new maplibregl.Popup({ offset: 14 }).setHTML(popupHtml(event.label, event.place)))
            .addTo(map)
        );
      }

      if (!bounds.isEmpty()) map.fitBounds(bounds, { padding: 52, maxZoom: 14, duration: 0 });

      // The trip draws itself once, origin to destination.
      if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
      const began = performance.now();
      const draw = (now: number) => {
        const progress = Math.min(Math.max(now - began, 0) / DRAW_MS, 1);
        partialLine(paths, 1 - (1 - progress) ** 2).forEach((coordinates, index) => {
          map.getSource<maplibregl.GeoJSONSource>(`leg-${index}`)?.setData({
            type: "Feature",
            properties: {},
            geometry: { type: "LineString", coordinates },
          });
        });
        if (progress < 1) frame = requestAnimationFrame(draw);
      };
      frame = requestAnimationFrame(draw);
    });

    return () => {
      cancelAnimationFrame(frame);
      markers.forEach((marker) => marker.remove());
      map.remove();
    };
  }, [itinerary, eventMarkers, theme]);

  return (
    <div
      ref={containerRef}
      className={cn("w-full overflow-hidden rounded-xl border", className)}
      role="img"
      aria-label="Map of your journey"
    />
  );
}
