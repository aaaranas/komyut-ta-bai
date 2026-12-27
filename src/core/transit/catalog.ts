import { routeGeometry, routeRecords, stopRecords, transferRecords } from "@/data";
import type { RouteRecord, StopRecord, TransferRecord } from "@/data/schema";
import { normalizeNetwork } from "@/core/transit/normalize";
import { inMetroCebu, routeScope, type RouteScope } from "@/core/transit/scope";
import type { Mode, Network, Route, Stop, StopType } from "@/core/transit/types";

/** A complete dataset snapshot: what an upload stores and the planner reads. */
export interface DatasetPayload {
  version: string;
  stops: StopRecord[];
  routes: RouteRecord[];
  transfers: TransferRecord[];
  /** Road-following [lng, lat] lines by route id. */
  geometry: Record<string, [number, number][]>;
}

/** The dataset shipped with the app, used until a snapshot is uploaded and activated. */
export const BUNDLED_DATASET: DatasetPayload = {
  version: "bundled",
  stops: stopRecords,
  routes: routeRecords,
  transfers: transferRecords,
  geometry: routeGeometry,
};

interface Catalog {
  payload: DatasetPayload;
  network: Network;
  stopsById: ReadonlyMap<string, Stop>;
  routesById: ReadonlyMap<string, Route>;
  routesByStop: ReadonlyMap<string, Route[]>;
  inScope: ReadonlySet<string>;
  scopedStops: Stop[];
  scopeOfRoute: ReadonlyMap<string, RouteScope>;
}

function build(payload: DatasetPayload): Catalog {
  const network = normalizeNetwork(payload.stops, payload.routes, payload.transfers);
  const routesByStop = new Map<string, Route[]>();
  for (const route of network.routes) {
    for (const stopId of new Set(route.stop_ids)) {
      routesByStop.set(stopId, [...(routesByStop.get(stopId) ?? []), route]);
    }
  }
  const scopedStops = network.stops.filter(inMetroCebu);
  const inScope = new Set(scopedStops.map((stop) => stop.id));
  return {
    payload,
    network,
    stopsById: new Map(network.stops.map((stop) => [stop.id, stop])),
    routesById: new Map(network.routes.map((route) => [route.id, route])),
    routesByStop,
    inScope,
    scopedStops,
    scopeOfRoute: new Map(network.routes.map((route) => [route.id, routeScope(route, (id) => inScope.has(id))])),
  };
}

/**
 * Single access point for the active dataset. The planner reads only this
 * snapshot; `installDataset` swaps it on the server and in the browser.
 */
let active: Catalog = build(BUNDLED_DATASET);

export function installDataset(payload: DatasetPayload): void {
  if (payload.version !== active.payload.version) active = build(payload);
}

export const datasetVersion = (): string => active.payload.version;
export const activeDataset = (): DatasetPayload => active.payload;
export const getNetwork = (): Network => active.network;
export const allStops = (): Stop[] => active.network.stops;
export const allRoutes = (): Route[] => active.network.routes;
/** Stops the planner can route to and from. */
export const scopedStops = (): Stop[] => active.scopedStops;

/** Stops where a trip can start or end: those on a route the planner uses. */
export function servedStops(): Stop[] {
  return active.scopedStops.filter((stop) => routesAt(stop.id).some((route) => scopeOf(route) !== "out"));
}

export function getStop(stopId: string): Stop | undefined {
  return active.stopsById.get(stopId);
}

export function getRoute(routeId: string): Route | undefined {
  return active.routesById.get(routeId);
}

/** A route's stops in travel order. */
export function orderedStopsOf(route: Route): Stop[] {
  return route.stop_ids.map((stopId) => active.stopsById.get(stopId)).filter((stop): stop is Stop => stop !== undefined);
}

/** Routes that call at a stop. */
export function routesAt(stopId: string): Route[] {
  return active.routesByStop.get(stopId) ?? [];
}

/** Road-following line for a route, if one has been traced. */
export function getRouteGeometry(routeId: string): [number, number][] | undefined {
  return active.payload.geometry[routeId];
}

export const HUB_STOP_TYPES: StopType[] = ["terminal", "port"];

/** Notable interchange hubs (terminals and ports), terminals listed first. */
export function majorHubs(): Stop[] {
  return active.scopedStops
    .filter((stop) => HUB_STOP_TYPES.includes(stop.type))
    .sort((a, b) => HUB_STOP_TYPES.indexOf(a.type) - HUB_STOP_TYPES.indexOf(b.type));
}

/** Is this stop inside Metro Cebu (the study area the planner routes)? */
export function stopInScope(stopId: string): boolean {
  return active.inScope.has(stopId);
}

/** Whether a route is fully, partly, or not routed in Metro Cebu. */
export function scopeOf(route: Route): RouteScope {
  return active.scopeOfRoute.get(route.id) ?? "out";
}

/** Modes with at least one route the planner can use. */
export function plannableModes(): Set<Mode> {
  return new Set(active.network.routes.filter((route) => scopeOf(route) !== "out").map((route) => route.mode));
}
