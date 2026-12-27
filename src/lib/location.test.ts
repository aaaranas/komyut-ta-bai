import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { accuracyRing } from "@/lib/location";

describe("accuracy ring", () => {
  it("is as wide as the phone's accuracy", () => {
    // 111.195 m is 0.001° of latitude; at 60° N the same distance is 0.002° of longitude (cos 60° = 0.5).
    const ring = accuracyRing({ lat: 60, lng: 120, accuracy_m: 111.195 }, 4);
    const rounded = ring.map(([lng, lat]) => [Number(lng.toFixed(6)), Number(lat.toFixed(6))]);
    assert.deepEqual(rounded, [[120.002, 60], [120, 60.001], [119.998, 60], [120, 59.999], [120.002, 60]]);
  });
});
