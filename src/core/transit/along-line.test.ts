import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { arrowPoints, rideLine } from "@/core/transit/along-line";
import { haversineKm } from "@/core/transit/geo";
import type { Line } from "@/core/transit/road-line";
import { cebuBrtGeometry, cebuBrtRoutes, cebuBrtStops } from "@/data/cebu-brt";

const near = (actual: number, expected: number, tolerance: number) => assert.ok(Math.abs(actual - expected) <= tolerance, `${actual} is not ${expected} ± ${tolerance}`);

describe("direction arrows", () => {
  it("sits halfway between stops and points the way the line runs", () => {
    // North 0.01° (0.01 × 111,195 = 1,112 m), then east 0.01°.
    const line: Line = [[123.9, 10.3], [123.9, 10.31], [123.91, 10.31]];
    const stops = [{ lat: 10.3, lng: 123.9 }, { lat: 10.31, lng: 123.9 }, { lat: 10.31, lng: 123.91 }];
    const [north, east] = arrowPoints(line, stops);
    near(north.lat, 10.305, 1e-6);
    near(north.bearing, 0, 1e-6);
    near(north.gap_m, 1112, 1);
    near(east.lng, 123.905, 1e-6);
    near(east.bearing, 90, 1e-6);

    const back = arrowPoints([...line].reverse(), [...stops].reverse());
    assert.deepEqual(back.map(({ bearing }) => Math.round(bearing)), [270, 180]);
  });

  it("takes the first pass where a line comes back over itself", () => {
    // North past A and B to C, then back south to D beside A.
    const line: Line = [[123.9, 10.3], [123.9, 10.32], [123.9, 10.3]];
    const stops = [{ lat: 10.3, lng: 123.9 }, { lat: 10.31, lng: 123.9 }, { lat: 10.32, lng: 123.9 }, { lat: 10.3, lng: 123.9 }];
    assert.deepEqual(arrowPoints(line, stops).map(({ bearing }) => Math.round(bearing)), [0, 0, 180]);
  });

  it("fills a long gap step by step", () => {
    // 0.05° north is 5,560 m: one arrow, then 2 at 2,780 m, then 4 at 1,390 m. Another halving would go under 1,200 m.
    const arrows = arrowPoints([[123.9, 10.3], [123.9, 10.35]], [{ lat: 10.3, lng: 123.9 }, { lat: 10.35, lng: 123.9 }]);
    assert.deepEqual(arrows.map(({ gap_m }) => Math.round(gap_m / 10)), [556, 278, 278, 139, 139, 139, 139]);
    near(arrows[0].lat, 10.325, 1e-6);
    near(arrows[1].lat, 10.3125, 1e-6);
  });

  it("covers the Cebu BRT from end to end", () => {
    const at = new Map(cebuBrtStops.map((stop) => [stop.id, stop]));
    for (const { id, stops, stop_km } of cebuBrtRoutes) {
      const ordered = stops.map(({ stop_id }) => at.get(stop_id)!);
      assert.ok(arrowPoints(cebuBrtGeometry[id], ordered).length >= stops.length - 1);
      const road = rideLine(cebuBrtGeometry[id], ordered, ordered.map((stop) => stop.id))!;
      const km = road.slice(1).reduce((sum, [lng, lat], i) => sum + haversineKm({ lng: road[i][0], lat: road[i][1] }, { lng, lat }), 0);
      // The traced road is within 0.5 km of the operator's distance.
      near(km, stop_km!.at(-1)!, 0.5);
    }
  });
});

describe("the road a ride takes", () => {
  // East 0.02° with a stop every 0.01°, bending north in between.
  const line: Line = [[123.9, 10.3], [123.905, 10.305], [123.91, 10.3], [123.92, 10.3]];
  const stops = [{ id: "a", lat: 10.3, lng: 123.9 }, { id: "b", lat: 10.3, lng: 123.91 }, { id: "c", lat: 10.3, lng: 123.92 }];
  const rounded = (part: Line | null) => part?.map((point) => point.map((value) => Number(value.toFixed(5))));

  it("cuts the line at the first and last stop ridden", () => {
    assert.deepEqual(rounded(rideLine(line, stops, ["a", "b"])), [[123.9, 10.3], [123.905, 10.305], [123.91, 10.3]]);
    assert.deepEqual(rounded(rideLine(line, stops, ["b", "c"])), [[123.91, 10.3], [123.92, 10.3]]);
  });

  it("turns the line around for a ride the other way", () => {
    assert.deepEqual(rounded(rideLine(line, stops, ["b", "a"])), [[123.91, 10.3], [123.905, 10.305], [123.9, 10.3]]);
  });

  it("has no line for stops the route doesn't join", () => {
    assert.equal(rideLine(line, stops, ["a", "c"]), null);
    assert.equal(rideLine([], stops, ["a", "b"]), null);
  });
});
