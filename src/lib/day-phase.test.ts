import assert from "node:assert/strict";
import { it } from "node:test";
import { dayPhase } from "@/lib/day-phase";

it("follows Cebu's clock, eight hours ahead of UTC", () => {
  assert.equal(dayPhase(new Date("2026-06-01T04:00:00Z")), "day"); // 12:00
  assert.equal(dayPhase(new Date("2026-06-01T09:30:00Z")), "golden"); // 17:30
  assert.equal(dayPhase(new Date("2026-06-01T10:30:00Z")), "night"); // 18:30
  assert.equal(dayPhase(new Date("2026-05-31T21:15:00Z")), "golden"); // 05:15
  assert.equal(dayPhase(new Date("2026-05-31T21:14:00Z")), "night"); // 05:14
});
