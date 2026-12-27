import type { DatasetRecords, ValidationIssue } from "@/core/transit/validate";
import { MODES, type Mode, type SourceTier, type StopType } from "@/core/transit/types";
import type { DepartureRecord, FareRecord, RouteRecord, ServiceWindowRecord, StopRecord } from "@/data/schema";

/**
 * Reads and writes the QGIS layers described in docs/DATASET.md: a point layer
 * of stops and a line layer of routes, both GeoJSON in WGS84.
 */
type Props = Record<string, unknown>;
interface Feature {
  type: "Feature";
  properties: Props;
  geometry: { type: string; coordinates: unknown } | null;
}
export interface FeatureCollection {
  type: "FeatureCollection";
  features: Feature[];
}

const STOP_TYPES: readonly StopType[] = ["terminal", "port", "street_stop"];
const MODE_ALIASES: Record<string, Mode> = {
  puj: "jeepney",
  ejeepney: "mjeepney",
  modernjeepney: "mjeepney",
  brt: "cbrt",
  cebubrt: "cbrt",
  provincialbus: "bus",
  van: "vhire",
};

const issue = (code: string, message: string): ValidationIssue => ({ level: "error", code, message });

const text = (props: Props, key: string): string => {
  const value = props[key];
  return value === null || value === undefined ? "" : String(value).trim();
};
const num = (props: Props, key: string): number | undefined => {
  const raw = text(props, key);
  if (raw === "") return undefined;
  const value = Number(raw);
  return Number.isFinite(value) ? value : NaN;
};
/** QGIS writes dates as YYYY-MM-DD or YYYY/MM/DD. */
const day = (props: Props, key: string): string | undefined => text(props, key).replaceAll("/", "-").slice(0, 10) || undefined;

function mode(value: string): Mode | null {
  const key = value.toLowerCase().replace(/[^a-z]/g, "");
  if ((MODES as readonly string[]).includes(key)) return key as Mode;
  return MODE_ALIASES[key] ?? null;
}

function sourceFields(props: Props) {
  const tier = num(props, "source_tier");
  return {
    source: text(props, "source") || undefined,
    source_tier: tier === 1 || tier === 2 || tier === 3 ? (tier as SourceTier) : undefined,
    retrieved_date: day(props, "retrieved_date"),
  };
}

const isVerified = (props: Props) => text(props, "verification_status").toLowerCase() === "verified";

/** Checks the wrapper and CRS shared by both layers; returns its features. */
function readLayer(raw: unknown, layer: string, issues: ValidationIssue[]): Feature[] {
  const collection = raw as Partial<FeatureCollection> & { crs?: { properties?: { name?: string } } };
  if (!collection || collection.type !== "FeatureCollection" || !Array.isArray(collection.features)) {
    issues.push(issue("not_geojson", `The ${layer} file is not a GeoJSON FeatureCollection.`));
    return [];
  }
  const crs = collection.crs?.properties?.name;
  if (crs && !/CRS84|EPSG:+4326/i.test(crs)) {
    issues.push(issue("wrong_crs", `The ${layer} layer uses ${crs}. Export it from QGIS as EPSG:4326 (WGS84).`));
    return [];
  }
  return collection.features.map((feature) => ({ ...feature, properties: feature.properties ?? {} }));
}

const isPosition = (value: unknown): value is [number, number] =>
  Array.isArray(value) && value.length >= 2 && Number.isFinite(value[0]) && Number.isFinite(value[1]);
const isDegrees = ([lng, lat]: [number, number]) => Math.abs(lng) <= 180 && Math.abs(lat) <= 90;

export function parseStops(raw: unknown): { stops: StopRecord[]; issues: ValidationIssue[] } {
  const issues: ValidationIssue[] = [];
  const stops: StopRecord[] = [];
  readLayer(raw, "stops", issues).forEach((feature, index) => {
    const props = feature.properties;
    const id = text(props, "stop_id");
    const where = id ? `Stop "${id}"` : `Stop feature ${index + 1}`;
    if (!id) issues.push(issue("missing_field", `${where} has no stop_id.`));
    const name = text(props, "name");
    if (!name) issues.push(issue("missing_field", `${where} has no name.`));
    const municipality = text(props, "municipality");
    if (!municipality) issues.push(issue("missing_field", `${where} has no municipality.`));
    const type = (text(props, "stop_type") || "street_stop") as StopType;
    if (!STOP_TYPES.includes(type)) issues.push(issue("invalid_value", `${where} has stop_type "${type}"; use ${STOP_TYPES.join(", ")}.`));
    const geometry = feature.geometry;
    if (!geometry) {
      issues.push(issue("missing_coordinates", `${where} has no coordinates.`));
      return;
    }
    if (geometry.type !== "Point" || !isPosition(geometry.coordinates)) {
      issues.push(issue("invalid_geometry", `${where} must be a single point.`));
      return;
    }
    if (!isDegrees(geometry.coordinates)) {
      issues.push(issue("wrong_crs", `${where} isn't in degrees. Export the layer as EPSG:4326 (WGS84).`));
      return;
    }
    stops.push({
      id,
      name,
      lat: geometry.coordinates[1],
      lng: geometry.coordinates[0],
      municipality,
      type,
      ...sourceFields(props),
      verified_date: day(props, "verified_date"),
      unverified: isVerified(props) ? undefined : true,
      field_lat: num(props, "field_lat"),
      field_lng: num(props, "field_lng"),
    });
  });
  return { stops, issues };
}

function readLine(feature: Feature): [number, number][] | null {
  const { type, coordinates } = feature.geometry ?? { type: "", coordinates: null };
  // QGIS exports line layers as MultiLineString even when every part is one line.
  const parts = type === "LineString" ? [coordinates] : type === "MultiLineString" ? (coordinates as unknown[]) : [];
  if (!Array.isArray(parts) || parts.length === 0) return null;
  const points = parts.flat() as unknown[];
  return points.length >= 2 && points.every(isPosition) ? points.map(([lng, lat]) => [lng, lat]) as [number, number][] : null;
}

function readFare(props: Props): FareRecord {
  const base = num(props, "fare_base") ?? NaN;
  const discounted = num(props, "fare_discounted");
  const perKm = num(props, "fare_per_km");
  if (perKm === undefined) return { base_fare: base, flat: true, ...(discounted === undefined ? {} : { discounted_fare: discounted }) };
  const baseKm = num(props, "fare_base_km");
  return {
    base_fare: base,
    per_km: perKm,
    ...(baseKm === undefined ? {} : { base_km: baseKm }),
    ...(discounted === undefined ? {} : { discounted_fare: discounted }),
  };
}

/** Optional JSON attribute, e.g. a per-day schedule. */
function readJson<T>(props: Props, key: string, where: string, issues: ValidationIssue[]): T[] | undefined {
  const value = props[key];
  if (value === null || value === undefined || value === "") return undefined;
  try {
    const parsed = typeof value === "string" ? JSON.parse(value) : value;
    if (Array.isArray(parsed)) return parsed as T[];
  } catch {
    // reported below
  }
  issues.push(issue("invalid_value", `${where} has a malformed ${key} attribute.`));
  return undefined;
}

export function parseRoutes(raw: unknown): {
  routes: RouteRecord[];
  geometry: Record<string, [number, number][]>;
  issues: ValidationIssue[];
} {
  const issues: ValidationIssue[] = [];
  const routes: RouteRecord[] = [];
  const geometry: Record<string, [number, number][]> = {};
  readLayer(raw, "routes", issues).forEach((feature, index) => {
    const props = feature.properties;
    const id = text(props, "route_id");
    const where = id ? `Route "${id}"` : `Route feature ${index + 1}`;
    for (const key of ["route_id", "name", "mode", "operator", "stop_ids", "first_trip", "last_trip"]) {
      if (!text(props, key)) issues.push(issue("missing_field", `${where} has no ${key}.`));
    }
    const routeMode = mode(text(props, "mode"));
    if (!routeMode && text(props, "mode")) {
      issues.push(issue("invalid_value", `${where} has mode "${text(props, "mode")}"; use ${MODES.join(", ")}.`));
    }
    const direction = text(props, "direction") || "one_way";
    if (direction !== "one_way" && direction !== "both_ways") {
      issues.push(issue("invalid_value", `${where} has direction "${direction}"; use one_way or both_ways.`));
    }
    // A missing line is allowed (straight segments are drawn); a broken one is not.
    if (feature.geometry) {
      const line = readLine(feature);
      if (!line) issues.push(issue("invalid_geometry", `${where} must be a line with at least two points.`));
      else if (!line.every(isDegrees)) issues.push(issue("wrong_crs", `${where} isn't in degrees. Export the layer as EPSG:4326 (WGS84).`));
      // Exports draw straight lines between stops for untraced routes; those are not road geometry.
      else if (text(props, "line_source") !== "stops" || line.length !== text(props, "stop_ids").split(/[;,|]/).length) geometry[id] = line;
    }
    const evidence = text(props, "headway_evidence");
    const schedule = readJson<ServiceWindowRecord>(props, "schedule", where, issues);
    const departures = readJson<DepartureRecord>(props, "departures", where, issues);
    if (schedule?.some((w) => typeof w?.first_trip !== "string" || typeof w?.last_trip !== "string" || typeof w?.days !== "string" || typeof w?.frequency !== "string")) {
      issues.push(issue("invalid_value", `${where} has a schedule entry without days, first_trip, last_trip, or frequency.`));
      return;
    }
    if (departures?.some((d) => typeof d?.days !== "string" || !Array.isArray(d?.times))) {
      issues.push(issue("invalid_value", `${where} has a departures entry without days or times.`));
      return;
    }
    routes.push({
      id,
      name: text(props, "name"),
      code: text(props, "route_number") || undefined,
      mode: routeMode ?? "jeepney",
      operator: text(props, "operator"),
      stops: text(props, "stop_ids")
        .split(/[;,|]/)
        .map((stop) => stop.trim())
        .filter(Boolean)
        .map((stop_id, i) => ({ stop_id, sequence: i + 1 })),
      ...(text(props, "stop_km") ? { stop_km: text(props, "stop_km").split(/[;,|]/).map(Number) } : {}),
      fare: readFare(props),
      duration_mins: num(props, "duration_mins") ?? NaN,
      frequency_mins: num(props, "headway_mins") ?? NaN,
      first_trip: text(props, "first_trip"),
      last_trip: text(props, "last_trip"),
      schedule,
      departures,
      direction: direction === "both_ways" ? "both_ways" : "one_way",
      headway_evidence: evidence === "published" || evidence === "observed" || evidence === "estimate" ? evidence : undefined,
      notes: text(props, "notes") || undefined,
      ...sourceFields(props),
      source_url: text(props, "source_url") || undefined,
      verified_date: day(props, "verified_date") ?? "",
      unverified: isVerified(props) ? undefined : true,
    });
  });
  return { routes, geometry, issues };
}

const drop = (props: Props): Props => Object.fromEntries(Object.entries(props).filter(([, value]) => value !== undefined));

/** The active dataset as QGIS layers, in the same shape uploads use. */
export function toGeoJson({ stops, routes, geometry }: DatasetRecords): { stops: FeatureCollection; routes: FeatureCollection } {
  const byId = new Map(stops.map((stop) => [stop.id, stop]));
  return {
    stops: {
      type: "FeatureCollection",
      features: stops.map((stop) => ({
        type: "Feature",
        geometry: { type: "Point", coordinates: [stop.lng, stop.lat] },
        properties: drop({
          stop_id: stop.id,
          name: stop.name,
          municipality: stop.municipality,
          stop_type: stop.type,
          source: stop.source,
          source_tier: stop.source_tier,
          retrieved_date: stop.retrieved_date,
          verification_status: stop.unverified || !stop.verified_date ? "unverified" : "verified",
          verified_date: stop.verified_date,
          field_lat: stop.field_lat,
          field_lng: stop.field_lng,
        }),
      })),
    },
    routes: {
      type: "FeatureCollection",
      features: routes.map((route) => {
        const ordered = [...route.stops].sort((a, b) => a.sequence - b.sequence).map((stop) => stop.stop_id);
        const line = geometry[route.id] ?? ordered.flatMap((id) => {
          const stop = byId.get(id);
          return stop ? [[stop.lng, stop.lat] as [number, number]] : [];
        });
        return {
          type: "Feature" as const,
          geometry: { type: "LineString", coordinates: line },
          properties: drop({
            route_id: route.id,
            name: route.name,
            route_number: route.code,
            mode: route.mode,
            operator: route.operator,
            direction: route.direction ?? "both_ways",
            stop_ids: ordered.join(";"),
            stop_km: route.stop_km?.join(";"),
            fare_base: route.fare.base_fare,
            fare_per_km: "per_km" in route.fare ? route.fare.per_km : undefined,
            fare_base_km: "base_km" in route.fare ? route.fare.base_km : undefined,
            fare_discounted: route.fare.discounted_fare,
            duration_mins: route.duration_mins,
            headway_mins: route.frequency_mins,
            first_trip: route.first_trip,
            last_trip: route.last_trip,
            schedule: route.schedule ? JSON.stringify(route.schedule) : undefined,
            departures: route.departures ? JSON.stringify(route.departures) : undefined,
            headway_evidence: route.headway_evidence,
            source: route.source,
            source_tier: route.source_tier,
            source_url: route.source_url,
            retrieved_date: route.retrieved_date,
            verification_status: route.unverified ? "unverified" : "verified",
            verified_date: route.verified_date,
            notes: route.notes,
            line_source: geometry[route.id] ? "traced" : "stops",
          }),
        };
      }),
    },
  };
}
