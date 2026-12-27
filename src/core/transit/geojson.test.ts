import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { BUNDLED_DATASET } from "@/core/transit/catalog";
import { TEST_DATASET } from "@/core/transit/fixture";
import { parseRoutes, parseStops, toGeoJson } from "@/core/transit/geojson";
import { distanceToLineM } from "@/core/transit/geo";
import { normalizeNetwork } from "@/core/transit/normalize";
import { unreachablePairs, validateDataset } from "@/core/transit/validate";

const stop = (id: string, lat: number, extra = {}) => ({ id, name: id, lat, lng: 123.9, municipality: "Cebu City", type: "street_stop" as const, ...extra });
const route = (id: string, stops: string[], extra = {}) => ({
  id, name: id, mode: "jeepney" as const, operator: "Test", stops: stops.map((stop_id, i) => ({ stop_id, sequence: i + 1 })),
  fare: { base_fare: 13, flat: true as const }, duration_mins: 10, frequency_mins: 10, first_trip: "05:00", last_trip: "21:00",
  verified_date: "2026-12-01", source_tier: 1 as const, direction: "one_way" as const, ...extra,
});
const base = { transfers: [], geometry: {} };

describe("QGIS layers", () => {
  it("round-trips a dataset without changing the network", () => {
    const dataset = { ...TEST_DATASET, geometry: { "test-ferry": [[123.9, 11.1], [123.85, 11.12], [123.8, 11.16]] as [number, number][] } };
    const layers = toGeoJson(dataset);
    const stops = parseStops(layers.stops);
    const routes = parseRoutes(layers.routes);
    assert.deepEqual([...stops.issues, ...routes.issues], []);
    assert.deepEqual(routes.geometry, dataset.geometry);
    const before = normalizeNetwork(dataset.stops, dataset.routes, dataset.transfers);
    const after = normalizeNetwork(stops.stops, routes.routes, dataset.transfers);
    assert.deepEqual(JSON.parse(JSON.stringify(after.routes)), JSON.parse(JSON.stringify(before.routes)));
    assert.equal(after.transfers.length, before.transfers.length);
  });

  it("keeps the Cebu BRT distances and road lines", () => {
    const { routes, geometry, issues } = parseRoutes(toGeoJson(BUNDLED_DATASET).routes);
    const southbound = routes.find((r) => r.id === "cbrt-southbound");
    assert.deepEqual(issues, []);
    assert.deepEqual(southbound?.stop_km?.slice(0, 3), [0, 1.3, 2.15]);
    assert.deepEqual(geometry["cbrt-southbound"], BUNDLED_DATASET.geometry["cbrt-southbound"]);
  });

  it("reads QGIS mode names and MultiLineString", () => {
    const line = { type: "MultiLineString", coordinates: [[[123.9, 10.3], [123.9, 10.31]]] };
    const properties = { route_id: "B", name: "B", mode: "Cebu BRT", operator: "DOTr", stop_ids: "a; b", fare_base: 15, duration_mins: 9, headway_mins: 10, first_trip: "05:00", last_trip: "21:00", source_tier: 2, verification_status: "verified", verified_date: "2026/12/01" };
    const { routes, geometry, issues } = parseRoutes({ type: "FeatureCollection", features: [{ type: "Feature", properties, geometry: line }] });
    assert.deepEqual(issues, []);
    assert.equal(routes[0].mode, "cbrt");
    assert.equal(routes[0].verified_date, "2026-12-01");
    assert.equal(geometry.B.length, 2);
  });

  it("names projected coordinates and missing attributes", () => {
    const { issues } = parseStops({
      type: "FeatureCollection",
      features: [
        { type: "Feature", properties: { stop_id: "a", name: "A", municipality: "Cebu City" }, geometry: { type: "Point", coordinates: [598000, 1139000] } },
        { type: "Feature", properties: { stop_id: "b" }, geometry: null },
      ],
    });
    assert.deepEqual(issues.map((i) => i.code), ["wrong_crs", "missing_field", "missing_field", "missing_coordinates"]);
  });
});

describe("dataset checks", () => {
  it("accepts the bundled dataset", () => {
    assert.deepEqual(validateDataset(BUNDLED_DATASET).errors, []);
  });

  it("accepts a dataset without routes, with one warning", () => {
    const report = validateDataset({ ...base, stops: [stop("a", 10.3), stop("b", 10.32)], routes: [] });
    assert.deepEqual(report.errors, []);
    assert.deepEqual(report.warnings.map((w) => w.code), ["no_routes"]);
  });

  it("refuses operator distances that don't match the stops", () => {
    const check = (stop_km: number[]) =>
      validateDataset({ ...base, stops: [stop("a", 10.3), stop("b", 10.32)], routes: [route("R", ["a", "b"], { stop_km })] }).errors.map((e) => e.code);
    assert.deepEqual(check([0, 2]), []);
    assert.deepEqual(check([0]), ["invalid_distance"]);
    assert.deepEqual(check([0, 0]), ["invalid_distance"]);
  });

  it("links a stop on no route to one nearby that is", () => {
    // 0.001° of latitude ≈ 111 m; × 1.3 at 4.5 km/h ≈ 1.93, so 2 minutes. "d" is as close to "c", but neither is on a route.
    const stops = [stop("a", 10.3), stop("b", 10.32), stop("c", 10.301), stop("d", 10.302)];
    const { transfers } = normalizeNetwork(stops, [route("R", ["a", "b"])], []);
    assert.deepEqual(transfers.map((t) => [t.from_stop_id, t.to_stop_id, t.minutes]), [["a", "c", 2], ["a", "d", 4]]);
  });

  it("measures distance to a route line", () => {
    // 0.0004° of longitude at 10.3°N ≈ 0.0004 × 109,526 m ≈ 43.8 m.
    const m = distanceToLineM({ lat: 10.305, lng: 123.9004 }, [[123.9, 10.3], [123.9, 10.31]]);
    assert.ok(Math.abs(m - 43.8) < 0.2, String(m));
  });

  it("warns, without blocking, about unverified routes and stops over 25 m from the line", () => {
    const report = validateDataset({
      ...base,
      stops: [stop("a", 10.3), stop("b", 10.32, { lng: 123.9004 })],
      routes: [route("R", ["a", "b"], { unverified: true, source_url: "https://example.com" })],
      geometry: { R: [[123.9, 10.3], [123.9, 10.32]] },
    });
    assert.deepEqual(report.errors, []);
    assert.deepEqual(report.warnings.map((w) => w.code), ["unverified", "stop_off_line", "unreachable_pairs"]);
  });

  it("counts unreachable pairs: a one-way line has no way back", () => {
    const network = normalizeNetwork([stop("a", 10.3), stop("b", 10.32), stop("c", 10.34)], [route("R", ["a", "b", "c"])], []);
    // Reachable: a→b, a→c, b→c. The other three of the six ordered pairs are not.
    assert.equal(unreachablePairs(network).pairs, 3);
  });

  it("does not accept a community source as verification on its own", () => {
    const report = validateDataset({ ...base, stops: [stop("a", 10.3), stop("b", 10.32)], routes: [route("R", ["a", "b"], { source_tier: 3 })] });
    assert.ok(report.warnings.some((w) => w.code === "tier_3_only"));
  });
});
