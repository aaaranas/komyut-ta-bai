import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { arrowPoints } from "@/core/transit/line-arrows";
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
    // C to D is 2,224 m, so round(2224 / 1200) = 2 arrows.
    assert.deepEqual(arrowPoints(line, stops).map(({ bearing }) => Math.round(bearing)), [0, 0, 180, 180]);
  });

  it("covers the Cebu BRT from end to end", () => {
    const at = new Map(cebuBrtStops.map((stop) => [stop.id, stop]));
    for (const { id, stops, stop_km } of cebuBrtRoutes) {
      const arrows = arrowPoints(cebuBrtGeometry[id], stops.map(({ stop_id }) => at.get(stop_id)!));
      assert.ok(arrows.length >= stops.length - 1);
      // The traced road is within 0.5 km of the operator's distance.
      near(arrows.reduce((sum, { gap_m }) => sum + gap_m, 0) / 1000, stop_km!.at(-1)!, 0.5);
    }
  });
});
