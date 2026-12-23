import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { travelTimeEffects } from "@/core/sensing/effects";
import {
  aggregateTravelTimes,
  deriveSegments,
  detectDeviation,
  flaggedRoutes,
  timeBinOf,
  trimTrace,
  type TracePoint,
} from "@/core/sensing/traces";
import type { RouteDeviation } from "@/core/sensing/types";
import type { Route, Stop } from "@/core/transit/types";

const stops: Stop[] = [0, 1, 2].map((i) => ({
  id: `S${i}`,
  name: `S${i}`,
  lat: 10.3 + i * 0.01,
  lng: 123.9,
  municipality: "Test",
  type: "street_stop",
}));
const route: Route = {
  id: "R",
  name: "R",
  mode: "jeepney",
  operator: "Test",
  stop_ids: stops.map((s) => s.id),
  fare: { kind: "flat", amount: 13 },
  duration_mins: 10,
  direction: "one_way",
  service: { kind: "frequency", windows: [], evidence: "published" },
  provenance: { status: "verified", date: "2026-01-01" },
};

/** A fix every 30 s moving north at ~1.1 km per 4 minutes. */
function ride(accuracy = 10): TracePoint[] {
  const points: TracePoint[] = [];
  for (let i = 0; i <= 16; i++) {
    points.push({ t: i * 30_000, lat: 10.3 + (i / 8) * 0.01, lng: 123.9, accuracy_m: accuracy });
  }
  return points;
}

describe("GPS trace segments", () => {
  it("derives adjacent stop-to-stop times", () => {
    const { segments } = deriveSegments(route, stops, ride(), () => 5);
    assert.deepEqual(
      segments.map((s) => [s.from_stop_id, s.to_stop_id, s.minutes]),
      [
        ["S0", "S1", 4],
        ["S1", "S2", 4],
      ]
    );
  });

  it("drops inaccurate fixes", () => {
    const { segments, quality } = deriveSegments(route, stops, ride(200), () => 5);
    assert.equal(segments.length, 0);
    assert.equal(quality.points_used, 0);
  });

  it("rejects travel against a one-way route", () => {
    const reversed = ride().map((p, i, all) => ({ ...p, t: all[all.length - 1 - i].t }));
    assert.equal(deriveSegments(route, stops, reversed, () => 5).segments.length, 0);
  });

  it("trims the first and last 200 m on the phone", () => {
    const kept = trimTrace(ride());
    // Fixes are ~139 m apart (0.00125° of latitude): two fixes, 0 and 139 m, fall inside 200 m at each end.
    assert.equal(kept.length, ride().length - 4);
    assert.ok(kept[0].lat > ride()[1].lat);
    assert.deepEqual(trimTrace([]), []);
    const still = ride().map((point) => ({ ...point, lat: 10.3 }));
    assert.deepEqual(trimTrace(still), [], "a trip that never leaves its start keeps nothing");
  });
});

describe("travel-time aggregation", () => {
  const now = new Date("2026-10-19T08:00:00Z"); // Monday 4 PM in Cebu
  const observation = (minutes: number, contributor: string, observed_at = "2026-10-18T23:30:00Z") => ({
    id: `${minutes}${contributor}${observed_at}`,
    route_id: "R",
    from_stop_id: "S0",
    to_stop_id: "S1",
    minutes,
    observed_at,
    contributor,
    trace_id: "t",
    replay: null,
  });

  it("bins by Cebu day type and part of day", () => {
    assert.equal(timeBinOf({ dow: 1, minutes: 7 * 60 + 30 }), "weekday-am_peak");
    assert.equal(timeBinOf({ dow: 1, minutes: 9 * 60 }), "weekday-midday");
    assert.equal(timeBinOf({ dow: 6, minutes: 17 * 60 }), "weekend-pm_peak");
    assert.equal(timeBinOf({ dow: 5, minutes: 25 * 60 }), "weekend-early"); // 1 AM on Saturday
  });

  it("takes the median per segment and time bin", () => {
    // 23:30 UTC Sunday is 7:30 AM Monday in Cebu; 03:00 UTC Monday is 11 AM.
    const aggregates = aggregateTravelTimes(
      [observation(4, "a"), observation(6, "b"), observation(20, "c"), observation(9, "a", "2026-10-19T03:00:00Z")],
      now
    );
    assert.deepEqual(aggregates.map((a) => [a.bin, a.median_mins, a.contributors]), [
      ["weekday-am_peak", 6, 3],
      ["weekday-midday", 9, 1],
    ]);
  });

  it("replaces the baseline only with three rides from two contributors, in the same bin", () => {
    const effects = (rides: ReturnType<typeof observation>[]) =>
      travelTimeEffects(aggregateTravelTimes(rides, now), "weekday-am_peak").length;
    assert.equal(effects([observation(4, "a"), observation(6, "b")]), 0);
    assert.equal(effects([observation(4, "a"), observation(5, "a"), observation(6, "a")]), 0);
    assert.equal(effects([observation(4, "a"), observation(5, "a"), observation(6, "b")]), 1);
    assert.equal(
      travelTimeEffects(aggregateTravelTimes([observation(4, "a"), observation(5, "a"), observation(6, "b")], now), "weekday-pm_peak").length,
      0
    );
  });

  it("never uses a time recorded at or after the departure", () => {
    assert.equal(aggregateTravelTimes([observation(4, "a", now.toISOString())], now).length, 0);
  });
});

describe("route deviations", () => {
  const line: [number, number][] = [
    [123.9, 10.3],
    [123.9, 10.32],
  ];
  const off = (from: number, to: number) => ride().map((p, i) => ({ ...p, lng: i >= from && i <= to ? 123.903 : 123.9 }));

  it("reports only the nearest stop and a rounded distance", () => {
    // 0.003° of longitude at 10.31°N ≈ 0.003 × 109,522 m ≈ 329 m, rounded to 350.
    assert.deepEqual(detectDeviation(line, stops, off(6, 9)), { near_stop_id: "S1", max_distance_m: 350 });
  });
  it("ignores drift too short to be a detour", () => {
    assert.equal(detectDeviation(line, stops, off(6, 7)), null);
    assert.equal(detectDeviation(undefined, stops, off(6, 9)), null);
  });
  it("flags a route after three rides by two riders", () => {
    const ride = (id: string, contributor: string): RouteDeviation => ({
      id, route_id: "R", near_stop_id: "S1", max_distance_m: 300, contributor, observed_at: "2026-10-19T08:00:00Z",
    });
    assert.equal(flaggedRoutes([ride("1", "a"), ride("2", "a"), ride("3", "a")]).length, 0);
    assert.equal(flaggedRoutes([ride("1", "a"), ride("2", "a"), ride("3", "b")])[0].rides, 3);
  });
});
