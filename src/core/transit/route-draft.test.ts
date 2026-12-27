import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { parseRoutes, toGeoJson } from "@/core/transit/geojson";
import { routeCode, routeTitle } from "@/core/transit/naming";
import { normalizeRoute } from "@/core/transit/normalize";
import { isDetour, joinLines, nearestLeg, osrmUrl, parseOsrm, type Line } from "@/core/transit/road-line";
import { applyDraft, automaticName, draftFromRoute, draftProblems, EMPTY_DRAFT, nameStops, readDraft, readLine, returnTrip, slug, type DraftStop, type RouteDraft } from "@/core/transit/route-draft";
import { validateDataset } from "@/core/transit/validate";

const at = (name: string, lat: number, id: string | null = null): DraftStop => ({ kind: "stop", id, name, municipality: "Cebu City", type: "street_stop", lat, lng: 123.9 });
const current = {
  stops: [{ id: "a", name: "A", lat: 10.3, lng: 123.9, municipality: "Cebu City", type: "street_stop" as const, verified_date: "2026-01-01" }],
  routes: [],
  transfers: [],
  geometry: {},
};
const draft: RouteDraft = {
  ...EMPTY_DRAFT,
  code: "00X",
  base_fare: 13,
  base_km: 4,
  per_km: 1.8,
  duration_mins: 20,
  headway_mins: 8,
  first_trip: "05:00",
  last_trip: "21:00",
  points: [at("A", 10.3, "a"), { kind: "guide", lat: 10.305, lng: 123.901 }, at("Peña Street", 10.31)],
};
const line: Line = [[123.9, 10.3], [123.901, 10.305], [123.9, 10.31]];
const save = (from: RouteDraft, to = current as Parameters<typeof applyDraft>[2]) => applyDraft(from, line, to, "2026-12-25");

describe("road lines", () => {
  const step = (...coordinates: Line) => ({ geometry: { coordinates } });
  const reply = {
    code: "Ok",
    waypoints: [{ distance: 3.4, name: "Colon Street" }, { distance: 41.6 }, { distance: 0 }],
    routes: [{ legs: [
      { distance: 1500, duration: 180, steps: [step([123.9, 10.3], [123.9, 10.31]), step([123.9, 10.31], [123.91, 10.31])] },
      { distance: 500, duration: 60, steps: [step([123.91, 10.31], [123.91, 10.32]), step([123.91, 10.32], [123.91, 10.32])] },
    ] }],
  };

  it("asks for longitude first, through every point", () => {
    assert.equal(
      osrmUrl("https://osrm.test/", [{ lat: 10.3, lng: 123.9 }, { lat: 10.31, lng: 123.91 }]),
      "https://osrm.test/route/v1/driving/123.900000,10.300000;123.910000,10.310000?overview=false&steps=true&geometries=geojson"
    );
  });

  it("reads one leg between each pair of points", () => {
    const road = parseOsrm(reply, 3)!;
    assert.deepEqual(road.off_road_m, [3, 42, 0]);
    assert.deepEqual(road.streets, ["Colon Street", "", ""]);
    assert.deepEqual(road.legs.map(({ km, car_minutes }) => [km, car_minutes]), [[1.5, 3], [0.5, 1]]);
    // The shared corner of two steps appears once.
    assert.deepEqual(road.legs[0].line, [[123.9, 10.3], [123.9, 10.31], [123.91, 10.31]]);
    assert.equal(joinLines(road.legs.map((leg) => leg.line)).length, 4);
    assert.equal(nearestLeg(road.legs, { lat: 10.302, lng: 123.9001 }), 0);
    assert.equal(nearestLeg(road.legs, { lat: 10.318, lng: 123.9101 }), 1);
  });

  it("tells no road from a broken reply", () => {
    assert.equal(parseOsrm({ code: "NoRoute" }, 2), null);
    assert.throws(() => parseOsrm({ code: "Ok", routes: [] }, 2));
    assert.throws(() => parseOsrm(reply, 4));
    assert.throws(() => parseOsrm(null, 2));
  });

  it("flags long detours, not trips around the block", () => {
    // 0.01° of latitude is 6371 × π/180 × 0.01 = 1.112 km, so 2.5 times that is 2.780 km.
    const from = { lat: 10.3, lng: 123.9 };
    const far = { lat: 10.31, lng: 123.9 };
    const leg = (km: number) => ({ line, km, car_minutes: 1 });
    assert.equal(isDetour(leg(2.7), from, far), false);
    assert.equal(isDetour(leg(2.9), from, far), true);
    // 0.0005° is 0.056 km: 0.3 km around a block is over 2.5 times, but only 0.24 km extra.
    assert.equal(isDetour(leg(0.3), from, { lat: 10.3005, lng: 123.9 }), false);
  });
});

describe("route drafts", () => {
  it("become a route that passes the dataset checks", () => {
    const { records, route_id } = save(draft);
    assert.equal(route_id, "jeepney-00x-a-pena-street");
    assert.deepEqual(validateDataset(records).errors, []);
    assert.deepEqual(records.stops.map((stop) => stop.id), ["a", "pena-street"]);
    assert.equal(records.stops[0].verified_date, "2026-01-01", "an untouched stop keeps its record");
    assert.equal(records.stops[1].unverified, true);
    assert.deepEqual(records.geometry[route_id], line);
    const route = normalizeRoute(records.routes[0]);
    assert.deepEqual(route.fare, { kind: "distance", base_fare: 13, base_km: 4, per_km: 1.8 });
    assert.equal(route.provenance.status, "unverified");
    assert.deepEqual([routeCode(route), routeTitle(route)], ["00X", "A – Peña Street"]);
  });

  it("open again as they were drawn, and replace the route they came from", () => {
    const first = save(draft);
    const again = draftFromRoute(first.route_id, first.records)!;
    assert.deepEqual(again.points.map((point) => point.kind), ["stop", "guide", "stop"]);
    assert.equal(again.name, "", "an automatic name stays automatic");
    const second = save({ ...again, base_fare: 15 }, first.records);
    assert.equal(second.route_id, first.route_id);
    assert.equal(second.records.routes.length, 1);
    assert.equal(second.records.stops.length, 2);
    assert.equal(second.records.routes[0].fare.base_fare, 15);
  });

  it("never reuse an id, and make the trip back a new route", () => {
    const first = save(draft);
    assert.equal(save(draft, first.records).route_id, "jeepney-00x-a-pena-street-2");
    const back = returnTrip(draftFromRoute(first.route_id, first.records)!);
    assert.deepEqual(back.points.map((point) => point.kind === "stop" && point.id), ["pena-street", "a"]);
    assert.equal(save(back, first.records).route_id, "jeepney-00x-pena-street-a");
  });

  it("mark a moved stop as unchecked", () => {
    const { records } = save({ ...draft, points: [at("A", 10.301, "a"), at("B", 10.31)] });
    assert.equal(records.stops[0].lat, 10.301);
    assert.equal(records.stops[0].unverified, true);
    assert.equal(records.stops[0].verified_date, undefined);
  });

  it("say what is missing and guess nothing", () => {
    assert.deepEqual(draftProblems(draft), []);
    assert.equal(draftProblems(EMPTY_DRAFT).length, 8);
    assert.deepEqual(draftProblems({ ...draft, points: [at("A", 10.3, "a"), at("A", 10.3, "a")] }), ["The same stop is listed twice in a row."]);
    assert.deepEqual(draftProblems({ ...draft, points: [at("A", 10.3), at("", 14.6)] }), ["Name every new stop.", "Every point must be in Cebu."]);
    assert.deepEqual(draftProblems({ ...draft, verified: true }), ["Enter the day you checked the route."]);
  });

  it("survive a QGIS round trip with their number and evidence", () => {
    const { records } = save({ ...draft, headway_evidence: "observed" });
    const { routes, issues } = parseRoutes(toGeoJson(records).routes);
    assert.deepEqual(issues, []);
    assert.deepEqual([routes[0].code, routes[0].headway_evidence], ["00X", "observed"]);
  });

  it("are read strictly from the network", () => {
    assert.deepEqual(readDraft(JSON.parse(JSON.stringify(draft))), draft);
    assert.equal(readDraft({ ...draft, mode: "tricycle" }), null);
    assert.equal(readDraft({ ...draft, points: [{ kind: "stop", name: "x" }] }), null);
    assert.equal(readDraft(null), null);
    assert.equal(readLine(null), null);
    assert.equal(readLine([[123.9, 10.3], [0, 0]]), undefined);
    assert.deepEqual(readLine(line), line);
  });

  it("name unnamed pins after their street, without repeating a name", () => {
    const pins = [at("", 10.3), at("", 10.301), { kind: "guide" as const, lat: 10.302, lng: 123.9 }, at("Mine", 10.303), at("", 10.304)];
    const named = nameStops(pins, ["Colon Street", "Colon Street", "Ignored", "Colon Street", ""], ["colon street", "Pinned stop"]);
    assert.deepEqual(named.map((point) => point.kind === "stop" && point.name), ["Colon Street 2", "Colon Street 3", false, "Mine", "Pinned stop 2"]);
  });

  it("name themselves after the number and the ends", () => {
    assert.equal(automaticName(draft), "Jeepney 00X · A – Peña Street");
    assert.equal(automaticName({ ...draft, code: "" }), "A – Peña Street");
    assert.equal(slug("  Sto. Niño / Colon "), "sto-nino-colon");
  });

  it("keeps the operator's distances until the stops change", () => {
    const { records, route_id } = save(draft);
    const routes = records.routes.map((r) => ({ ...r, stop_km: [0, 1.2] }));
    const edit = draftFromRoute(route_id, { stops: records.stops, routes })!;
    const saved = (changed: RouteDraft) => save(changed, { ...records, routes }).records.routes[0].stop_km;
    assert.deepEqual(saved({ ...edit, headway_mins: 9 }), [0, 1.2]);
    assert.equal(saved({ ...edit, points: [...edit.points, at("C", 10.32)] }), undefined);
  });
});
