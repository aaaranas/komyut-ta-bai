"use client";

import { LocateFixed } from "lucide-react";
import maplibregl from "maplibre-gl";
import "maplibre-gl/dist/maplibre-gl.css";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import BasemapSwitcher from "@/components/map/BasemapSwitcher";
import type { Mode } from "@/core/transit/types";
import type { OwnLocation } from "@/hooks/useOwnLocation";
import { useMapTheme } from "@/hooks/useMapTheme";
import { BASEMAPS, DEFAULT_BASEMAP_ID, MAP_DEFAULT_CENTER, MAP_DEFAULT_ZOOM, basemapStyle } from "@/lib/basemaps";
import {
  TRAFFIC_BASEMAP,
  TRAFFIC_REFRESH_MS,
  trafficAvailable,
  trafficCopyright,
  trafficSession,
  trafficStyle,
  trafficTiles,
  type TrafficSession,
} from "@/lib/google-traffic";
import { accuracyRing } from "@/lib/location";
import { dotMarker, plateMarker } from "@/lib/map-markers";
import { addRouteArrows } from "@/lib/route-arrows";
import { cn } from "@/lib/utils";

export interface MapLine {
  id: string;
  mode: Mode;
  color: string;
  /** Follows a traced road line rather than straight stop-to-stop links. */
  traced: boolean;
  /** One record covers both directions. */
  both_ways: boolean;
  coordinates: [number, number][];
}

export interface MapStop {
  lng: number;
  lat: number;
  name: string;
  /** Vehicles that stop here. */
  modes: Mode[];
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

/** One-way lines sit this far to their right, so the two directions of a route run side by side. */
const ONE_WAY_OFFSET = 2.5;

/** Matches the blue of the "you are here" dot. */
const OWN_BLUE = "#1da1f2";
const OWN_ZOOM = 15;

const OPTIONS = trafficAvailable ? [...BASEMAPS, TRAFFIC_BASEMAP] : BASEMAPS;

export default function LiveMapCanvas({
  lines,
  stops,
  markers,
  hidden,
  own,
  onTraffic,
  embedded = false,
}: {
  lines: MapLine[];
  stops: MapStop[];
  markers: LiveMarker[];
  hidden: Mode[];
  /** This phone, seen only here. */
  own: OwnLocation;
  /** Told when the traffic view opens or closes. */
  onTraffic: (on: boolean) => void;
  /** Leaves plain scrolling to the page around the map. */
  embedded?: boolean;
}) {
  const container = useRef<HTMLDivElement>(null);
  const [map, setMap] = useState<maplibregl.Map | null>(null);
  const [basemapId, setBasemapId] = useState(DEFAULT_BASEMAP_ID);
  const [traffic, setTraffic] = useState<TrafficSession | null>(null);
  const [copyright, setCopyright] = useState("");
  const [trafficFailed, setTrafficFailed] = useState(false);
  /** Where the map was, so switching the basemap doesn't move it. */
  const camera = useRef<{ center: maplibregl.LngLatLike; zoom: number }>({ center: MAP_DEFAULT_CENTER, zoom: MAP_DEFAULT_ZOOM });
  const wanted = useRef(DEFAULT_BASEMAP_ID);
  const theme = useMapTheme();
  const router = useRouter();
  /** The map keeps this phone in the middle until the rider drags it. */
  const [following, setFollowing] = useState(false);
  const centered = useRef(false);

  // Google is contacted only once the rider opens the traffic view.
  const chooseBasemap = async (id: string) => {
    wanted.current = id;
    setTrafficFailed(false);
    let session: TrafficSession | null = null;
    if (id === TRAFFIC_BASEMAP.id) {
      session = await trafficSession().catch(() => null);
      if (wanted.current !== id) return;
      if (!session) {
        wanted.current = basemapId;
        setTrafficFailed(true);
        return;
      }
    }
    setTraffic(session);
    setBasemapId(id);
    onTraffic(session !== null);
  };

  useEffect(() => {
    if (!container.current) return;
    const next = new maplibregl.Map({
      container: container.current,
      style: traffic ? trafficStyle(traffic) : basemapStyle(basemapId, theme),
      ...camera.current,
      attributionControl: { compact: true },
      cooperativeGestures: embedded,
    });
    next.addControl(new maplibregl.NavigationControl({ showCompass: false }));
    next.on("dragstart", () => setFollowing(false));
    next.on("moveend", () => {
      camera.current = { center: next.getCenter(), zoom: next.getZoom() };
    });
    // Not "load": that waits for every map tile, and routes should show on a slow connection.
    next.once("style.load", () => {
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
            "line-offset": ["case", ["get", "both_ways"], 0, ONE_WAY_OFFSET],
            // Lighter over traffic, so the road colors stay readable.
            "line-opacity": traffic ? 0.4 : traced ? 0.9 : 0.55,
            ...(traced ? {} : { "line-dasharray": [2, 2] }),
          },
        });
      }
      addRouteArrows(next, { id: "routes-arrows", source: "routes", offset: ONE_WAY_OFFSET, opacity: traffic ? 0.6 : 1 });
      next.addSource("own-accuracy", { type: "geojson", data: { type: "FeatureCollection", features: [] } });
      next.addLayer({ id: "own-accuracy", type: "fill", source: "own-accuracy", paint: { "fill-color": OWN_BLUE, "fill-opacity": 0.15 } });
      next.addSource("stops", {
        type: "geojson",
        data: { type: "FeatureCollection", features: [] },
      });
      next.addLayer({
        id: "stops",
        type: "circle",
        source: "stops",
        paint: {
          "circle-radius": ["interpolate", ["linear"], ["zoom"], 10, 2, 13, 4],
          "circle-color": "#ffffff",
          "circle-stroke-color": "#16181d",
          "circle-stroke-width": 1.5,
        },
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
  }, [lines, basemapId, traffic, theme, embedded]);

  useEffect(() => {
    if (!map || !traffic) return;
    let latest = 0;
    const credit = async () => {
      const request = ++latest;
      const bounds = map.getBounds();
      const text = await trafficCopyright(traffic, {
        zoom: map.getZoom(),
        north: bounds.getNorth(),
        south: bounds.getSouth(),
        east: bounds.getEast(),
        west: bounds.getWest(),
      }).catch(() => "");
      if (request === latest && text) setCopyright(text);
    };
    void credit();
    map.on("moveend", credit);
    const refresh = setInterval(() => {
      if (document.visibilityState !== "visible") return;
      map.getSource<maplibregl.RasterTileSource>("basemap")?.setTiles(trafficTiles(traffic));
    }, TRAFFIC_REFRESH_MS);
    return () => {
      latest = -1;
      map.off("moveend", credit);
      clearInterval(refresh);
    };
  }, [map, traffic]);

  useEffect(() => {
    if (!map) return;
    const shown: maplibregl.ExpressionSpecification = ["!", ["in", ["get", "mode"], ["literal", hidden]]];
    map.setFilter("routes-linked", ["all", ["==", ["get", "traced"], false], shown]);
    map.setFilter("routes-traced", ["all", ["==", ["get", "traced"], true], shown]);
    map.setFilter("routes-arrows", shown);
    map.getSource<maplibregl.GeoJSONSource>("stops")?.setData({
      type: "FeatureCollection",
      features: stops
        .filter(({ modes }) => modes.some((mode) => !hidden.includes(mode)))
        .map(({ lng, lat, name }) => ({ type: "Feature", properties: { name }, geometry: { type: "Point", coordinates: [lng, lat] } })),
    });
  }, [map, stops, hidden]);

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

  const { fix } = own;
  const phone = useRef<maplibregl.Marker | null>(null);
  useEffect(() => {
    if (!map) return;
    map.getSource<maplibregl.GeoJSONSource>("own-accuracy")?.setData({
      type: "FeatureCollection",
      features: fix ? [{ type: "Feature", properties: {}, geometry: { type: "Polygon", coordinates: [accuracyRing(fix)] } }] : [],
    });
    if (!fix) return;
    if (!phone.current) {
      const element = document.createElement("div");
      element.className = "maplibregl-user-location-dot";
      element.setAttribute("role", "img");
      element.setAttribute("aria-label", "Your phone");
      phone.current = new maplibregl.Marker({ element });
    }
    phone.current.setLngLat([fix.lng, fix.lat]).addTo(map);
  }, [map, fix]);
  // Gone with the position, or with the map it was on.
  const located = fix !== null;
  useEffect(() => {
    if (!map || !located) return;
    return () => {
      phone.current?.remove();
      phone.current = null;
    };
  }, [map, located]);

  useEffect(() => {
    if (!following) centered.current = false;
    if (!map || !fix || !following) return;
    // Zooms in on the first fix only, so the rider's own zoom is kept while the dot moves.
    map.easeTo({ center: [fix.lng, fix.lat], ...(centered.current ? {} : { zoom: Math.max(map.getZoom(), OWN_ZOOM) }) });
    centered.current = true;
  }, [map, fix, following]);

  // Off, then on and followed, then off again; after a drag it returns to the phone first.
  const locate = () => {
    const on = !own.shown || !following;
    setFollowing(on);
    if (on !== own.shown) own.show(on);
  };
  const followed = own.shown && following;

  return (
    <div className="relative h-full w-full">
      <div ref={container} className="h-full w-full" role="region" aria-label="Live map of Metro Cebu transit" />
      <BasemapSwitcher options={OPTIONS} value={basemapId} onChange={(id) => void chooseBasemap(id)} />
      <button
        type="button"
        onClick={locate}
        aria-label="Show my phone on the map"
        aria-pressed={own.shown}
        className={cn(
          "absolute right-2.5 top-20 z-10 grid size-[31px] place-items-center rounded-md border bg-card after:absolute after:-inset-1.5",
          followed ? "text-[#1da1f2]" : own.shown ? "text-foreground" : "text-muted-foreground hover:text-foreground"
        )}
      >
        <LocateFixed className="size-4" aria-hidden="true" />
      </button>
      {trafficFailed && (
        <p role="alert" className="absolute left-2 top-14 z-10 max-w-[70%] rounded-lg border bg-background px-3 py-2 text-sm">
          Google traffic can&apos;t be loaded right now.
        </p>
      )}
      {traffic && (
        <p className="pointer-events-none absolute bottom-2 left-2 z-10 max-w-[80%] rounded-md bg-white px-1.5 py-0.5 text-[0.6875rem] text-[#1f1f1f]">
          <span translate="no" className="text-xs">Google Maps</span>
          {copyright && ` ${copyright}`}
        </p>
      )}
    </div>
  );
}
