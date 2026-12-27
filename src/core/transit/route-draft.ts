import type { DatasetPayload } from "@/core/transit/catalog";
import { isWithinCebu, type LatLng } from "@/core/transit/geo";
import { MODE_NAME } from "@/core/transit/naming";
import type { Line } from "@/core/transit/road-line";
import { MODES, type Mode, type ServiceEvidence, type SourceTier, type StopType } from "@/core/transit/types";
import type { DatasetRecords } from "@/core/transit/validate";
import type { RouteRecord, StopRecord } from "@/data/schema";

/** A stop on the route being drawn: one already in the dataset, or a new one (id null). */
export interface DraftStop extends LatLng {
  kind: "stop";
  id: string | null;
  name: string;
  municipality: string;
  type: StopType;
}
/** A point that only pulls the line onto the right road. Vehicles don't stop there. */
export interface GuidePoint extends LatLng {
  kind: "guide";
}
export type DraftPoint = DraftStop | GuidePoint;

export interface RouteDraft {
  /** The route being edited, or null for a new one. */
  id: string | null;
  mode: Mode;
  /** What the sign on the vehicle says, e.g. "01K". */
  code: string;
  /** Empty: named after the first and last stops. */
  name: string;
  operator: string;
  fare_kind: "flat" | "distance";
  /** The flat fare, or the fare for the first `base_km`. */
  base_fare: number | null;
  base_km: number | null;
  per_km: number | null;
  /** Flat fares only; distance fares take the 20% statutory discount. */
  discounted_fare: number | null;
  duration_mins: number | null;
  headway_mins: number | null;
  headway_evidence: ServiceEvidence;
  first_trip: string;
  last_trip: string;
  direction: "one_way" | "both_ways";
  source: string;
  source_tier: SourceTier | null;
  verified: boolean;
  /** Day the route was checked, YYYY-MM-DD; used only when verified. */
  verified_date: string;
  notes: string;
  points: DraftPoint[];
}

export const EMPTY_DRAFT: RouteDraft = {
  id: null,
  mode: "jeepney",
  code: "",
  name: "",
  operator: "",
  fare_kind: "distance",
  base_fare: null,
  base_km: null,
  per_km: null,
  discounted_fare: null,
  duration_mins: null,
  headway_mins: null,
  headway_evidence: "estimate",
  first_trip: "",
  last_trip: "",
  direction: "one_way",
  source: "",
  source_tier: null,
  verified: false,
  verified_date: "",
  notes: "",
  points: [],
};

/** Recorded when the operator is left blank, so the app never guesses one. */
export const NO_OPERATOR = "Operator not recorded";

export const draftStops = (points: readonly DraftPoint[]): DraftStop[] =>
  points.filter((point): point is DraftStop => point.kind === "stop");

/** For a pin on a road the map has no name for. */
const PINNED = "Pinned stop";

/** Names the stops left unnamed after their street, numbered when that name is taken. */
export function nameStops(points: readonly DraftPoint[], streets: readonly string[], taken: readonly string[]): DraftPoint[] {
  const used = new Set([...taken, ...draftStops(points).map((stop) => stop.name)].map((name) => name.trim().toLowerCase()));
  return points.map((point, i) => {
    if (point.kind === "guide" || point.name.trim()) return point;
    const base = (streets[i] || PINNED).slice(0, 70);
    let name = base;
    for (let n = 2; used.has(name.toLowerCase()); n++) name = `${base} ${n}`;
    used.add(name.toLowerCase());
    return { ...point, name };
  });
}

const CLOCK = /^([01]\d|2[0-3]):[0-5]\d$/;
const amount = (value: number | null): value is number => value !== null && Number.isFinite(value) && value >= 0;

/** What still keeps a draft from being saved, in the order the form asks for it. */
export function draftProblems(draft: RouteDraft): string[] {
  const stops = draftStops(draft.points);
  const problems: string[] = [];
  if (!amount(draft.base_fare)) problems.push(draft.fare_kind === "flat" ? "Enter the fare." : "Enter the minimum fare.");
  if (draft.fare_kind === "distance") {
    if (!amount(draft.base_km)) problems.push("Enter how many kilometres the minimum fare covers.");
    if (!amount(draft.per_km)) problems.push("Enter the rate for each kilometre after that.");
  }
  if (stops.length < 2) problems.push("Add at least two stops.");
  if (stops.some((stop) => !stop.name.trim())) problems.push("Name every new stop.");
  if (stops.some((stop) => !stop.municipality.trim())) problems.push("Choose a city or town for every stop.");
  if (stops.some((stop, i) => i > 0 && stop.id !== null && stop.id === stops[i - 1].id)) problems.push("The same stop is listed twice in a row.");
  if (draft.points.some((point) => !isWithinCebu(point))) problems.push("Every point must be in Cebu.");
  if (draft.points[0]?.kind === "guide" || draft.points.at(-1)?.kind === "guide") problems.push("A route starts and ends at a stop, not at a guide point.");
  if (!(draft.duration_mins !== null && draft.duration_mins > 0)) problems.push("Enter how long the whole trip takes.");
  if (!(draft.headway_mins !== null && draft.headway_mins > 0)) problems.push("Enter the minutes between vehicles.");
  if (!CLOCK.test(draft.first_trip)) problems.push("Enter the first trip.");
  if (!CLOCK.test(draft.last_trip)) problems.push("Enter the last trip.");
  if (draft.verified && !/^\d{4}-\d{2}-\d{2}$/.test(draft.verified_date)) problems.push("Enter the day you checked the route.");
  return problems;
}

/** "Jeepney 01K · Colon – Urgello", or just the ends when there is no route number. */
export function automaticName({ mode, code, points }: Pick<RouteDraft, "mode" | "code" | "points">): string {
  const stops = draftStops(points);
  const ends = `${stops[0]?.name.trim() || "First stop"} – ${stops.at(-1)?.name.trim() || "Last stop"}`;
  return code.trim() ? `${MODE_NAME[mode]} ${code.trim()} · ${ends}` : ends;
}

export function slug(text: string): string {
  return text
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 60)
    .replace(/-$/, "");
}

/** Ids are permanent because reports refer to them, so a taken one gets a number. */
function freeId(text: string, taken: ReadonlySet<string>): string {
  const base = slug(text) || "item";
  let id = base;
  for (let n = 2; taken.has(id); n++) id = `${base}-${n}`;
  return id;
}

/** The dataset with the draft added, or with the route it edits replaced. */
export function applyDraft(
  draft: RouteDraft,
  /** The road line, or null to keep straight links between stops. */
  line: Line | null,
  current: DatasetRecords,
  /** YYYY-MM-DD */
  today: string
): { records: DatasetRecords; route_id: string } {
  const previous = current.routes.find((route) => route.id === draft.id);
  const provenance = {
    source: draft.source.trim() || undefined,
    source_tier: draft.source_tier ?? undefined,
    retrieved_date: today,
    verified_date: draft.verified ? draft.verified_date : undefined,
    unverified: draft.verified ? undefined : true,
  };
  const stops = new Map<string, StopRecord>(current.stops.map((stop) => [stop.id, stop]));
  const sequence: RouteRecord["stops"] = [];
  const guides: NonNullable<RouteRecord["guide_points"]> = [];
  for (const point of draft.points) {
    if (point.kind === "guide") {
      guides.push({ after: sequence.length, lat: point.lat, lng: point.lng });
      continue;
    }
    const { lat, lng, type } = point;
    const fields = { name: point.name.trim(), municipality: point.municipality.trim(), type, lat, lng };
    const existing = point.id === null ? undefined : stops.get(point.id);
    const id = existing?.id ?? freeId(point.name, new Set(stops.keys()));
    // A stop that was moved is no longer the position someone checked.
    if (!existing) stops.set(id, { id, ...fields, ...provenance });
    else if (existing.lat !== lat || existing.lng !== lng) stops.set(id, { ...existing, ...fields, ...provenance });
    else stops.set(id, { ...existing, ...fields });
    sequence.push({ stop_id: id, sequence: sequence.length + 1 });
  }

  const name = draft.name.trim() || automaticName(draft);
  const id = previous?.id ?? freeId(name, new Set(current.routes.map((route) => route.id)));
  const route: RouteRecord = {
    // Keeps what this form doesn't show, such as a per-day schedule from QGIS.
    ...previous,
    id,
    name,
    code: draft.code.trim() || undefined,
    mode: draft.mode,
    operator: draft.operator.trim() || NO_OPERATOR,
    stops: sequence,
    fare:
      draft.fare_kind === "flat"
        ? { base_fare: draft.base_fare ?? NaN, flat: true, ...(draft.discounted_fare === null ? {} : { discounted_fare: draft.discounted_fare }) }
        : { base_fare: draft.base_fare ?? NaN, base_km: draft.base_km ?? 0, per_km: draft.per_km ?? NaN },
    duration_mins: draft.duration_mins ?? NaN,
    frequency_mins: draft.headway_mins ?? NaN,
    headway_evidence: draft.headway_evidence,
    first_trip: draft.first_trip,
    last_trip: draft.last_trip,
    direction: draft.direction,
    notes: draft.notes.trim() || undefined,
    guide_points: guides.length > 0 ? guides : undefined,
    ...provenance,
    retrieved_date: previous?.retrieved_date ?? today,
    verified_date: draft.verified ? draft.verified_date : today,
  };
  // The operator's distances belong to the old stops in their old order.
  const ordered = [...(previous?.stops ?? [])].sort((a, b) => a.sequence - b.sequence);
  if (ordered.length !== sequence.length || ordered.some(({ stop_id }, i) => stop_id !== sequence[i].stop_id)) delete route.stop_km;
  const geometry = { ...current.geometry };
  delete geometry[id];
  if (line && line.length > 1) geometry[id] = line;
  return {
    records: {
      stops: [...stops.values()],
      routes: previous ? current.routes.map((item) => (item.id === id ? route : item)) : [...current.routes, route],
      transfers: current.transfers,
      geometry,
    },
    route_id: id,
  };
}

/** A saved route back in the form it was drawn in. */
export function draftFromRoute(id: string, { stops, routes }: Pick<DatasetPayload, "stops" | "routes">): RouteDraft | null {
  const route = routes.find((item) => item.id === id);
  if (!route) return null;
  const byId = new Map(stops.map((stop) => [stop.id, stop]));
  const points: DraftPoint[] = [];
  const guidesAfter = (count: number) =>
    points.push(...(route.guide_points ?? []).filter((g) => g.after === count).map(({ lat, lng }) => ({ kind: "guide" as const, lat, lng })));
  [...route.stops]
    .sort((a, b) => a.sequence - b.sequence)
    .forEach(({ stop_id }, i) => {
      const stop = byId.get(stop_id);
      if (!stop) return;
      const { name, municipality, type, lat, lng } = stop;
      points.push({ kind: "stop", id: stop_id, name, municipality, type, lat, lng });
      guidesAfter(i + 1);
    });
  const fare = route.fare;
  const flat = "flat" in fare;
  const draft: RouteDraft = {
    id,
    mode: route.mode,
    code: route.code ?? "",
    name: route.name,
    operator: route.operator === NO_OPERATOR ? "" : route.operator,
    fare_kind: flat ? "flat" : "distance",
    base_fare: fare.base_fare,
    base_km: flat ? null : (fare.base_km ?? null),
    per_km: flat ? null : fare.per_km,
    discounted_fare: fare.discounted_fare ?? null,
    duration_mins: route.duration_mins,
    headway_mins: route.frequency_mins,
    headway_evidence: route.headway_evidence ?? (route.unverified ? "estimate" : "published"),
    first_trip: route.first_trip,
    last_trip: route.last_trip,
    direction: route.direction ?? "both_ways",
    source: route.source ?? "",
    source_tier: route.source_tier ?? null,
    verified: !route.unverified,
    verified_date: route.unverified ? "" : route.verified_date,
    notes: route.notes ?? "",
    points,
  };
  return route.name === automaticName(draft) ? { ...draft, name: "" } : draft;
}

/** The same service the other way: a new, unverified route, since the trip back often uses other streets. */
export function returnTrip(draft: RouteDraft): RouteDraft {
  return { ...draft, id: null, name: "", verified: false, verified_date: "", points: draftStops(draft.points).reverse() };
}

const text = (value: unknown, max: number): string => (typeof value === "string" ? value.trim().slice(0, max) : "");
const number = (value: unknown): number | null => (typeof value === "number" && Number.isFinite(value) ? value : null);
const pick = <T extends string>(value: unknown, options: readonly T[], fallback: T): T =>
  options.includes(value as T) ? (value as T) : fallback;

const MAX_POINTS = 500;

/** Reads a draft sent by a browser. Null when it isn't one. */
export function readDraft(raw: unknown): RouteDraft | null {
  const input = raw as Partial<Record<keyof RouteDraft, unknown>> | null;
  if (!input || typeof input !== "object" || !MODES.includes(input.mode as Mode)) return null;
  if (!Array.isArray(input.points) || input.points.length > MAX_POINTS) return null;
  const points: DraftPoint[] = [];
  for (const point of input.points as Partial<Record<keyof DraftStop, unknown>>[]) {
    const lat = number(point?.lat);
    const lng = number(point?.lng);
    if (lat === null || lng === null) return null;
    if (point.kind === "guide") points.push({ kind: "guide", lat, lng });
    else {
      points.push({
        kind: "stop",
        id: typeof point.id === "string" ? point.id : null,
        name: text(point.name, 80),
        municipality: text(point.municipality, 60),
        type: pick<StopType>(point.type, ["street_stop", "terminal", "port"], "street_stop"),
        lat,
        lng,
      });
    }
  }
  const tier = number(input.source_tier);
  return {
    id: typeof input.id === "string" ? input.id : null,
    mode: input.mode as Mode,
    code: text(input.code, 10),
    name: text(input.name, 120),
    operator: text(input.operator, 80),
    fare_kind: pick(input.fare_kind, ["flat", "distance"], "distance"),
    base_fare: number(input.base_fare),
    base_km: number(input.base_km),
    per_km: number(input.per_km),
    discounted_fare: number(input.discounted_fare),
    duration_mins: number(input.duration_mins),
    headway_mins: number(input.headway_mins),
    headway_evidence: pick<ServiceEvidence>(input.headway_evidence, ["published", "observed", "estimate"], "estimate"),
    first_trip: text(input.first_trip, 5),
    last_trip: text(input.last_trip, 5),
    direction: pick(input.direction, ["one_way", "both_ways"], "one_way"),
    source: text(input.source, 200),
    source_tier: tier === 1 || tier === 2 || tier === 3 ? tier : null,
    verified: input.verified === true,
    verified_date: text(input.verified_date, 10),
    notes: text(input.notes, 500),
    points,
  };
}

const MAX_LINE = 20_000;

/** A road line sent by a browser: undefined when malformed, null when there is none. */
export function readLine(raw: unknown): Line | null | undefined {
  if (raw === null || raw === undefined) return null;
  if (!Array.isArray(raw) || raw.length < 2 || raw.length > MAX_LINE) return undefined;
  const ok = raw.every((p) => Array.isArray(p) && p.length === 2 && Number.isFinite(p[0]) && Number.isFinite(p[1]) && isWithinCebu({ lng: p[0], lat: p[1] }));
  return ok ? (raw as Line) : undefined;
}
