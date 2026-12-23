import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { ALL_OFF, CONSENT_VERSION, allows, parseChoices, tripNeedsLocation, type ConsentState } from "@/core/sensing/consent";
import { reviewQueue } from "@/core/sensing/moderation";
import type { MisuseFlag, Report } from "@/core/sensing/types";

const state = (extra: Partial<ConsentState> = {}): ConsentState => ({
  version: CONSENT_VERSION,
  accepted_at: "2026-12-23T00:00:00Z",
  adult: true,
  choices: { ...ALL_OFF, reporting: true },
  ...extra,
});

describe("consent gate", () => {
  it("allows only what is switched on", () => {
    assert.ok(allows(state(), "reporting"));
    assert.ok(!allows(state(), "travel_times"));
    assert.ok(!tripNeedsLocation(state()));
  });
  it("closes without acceptance, adulthood, or the current text", () => {
    assert.ok(!allows(state({ accepted_at: null }), "reporting"));
    assert.ok(!allows(state({ adult: false }), "reporting"));
    assert.ok(!allows(state({ version: "2020-01-01" }), "reporting"));
  });
  it("treats anything but true as off", () => {
    assert.deepEqual(parseChoices({ reporting: "yes", travel_times: 1, extra: true }), ALL_OFF);
  });
});

const report = (id: string, contributor: string, minute: number, extra: Partial<Report> = {}): Report => ({
  id,
  category: "delay",
  kind: "observation",
  stop_id: "S",
  route_id: "R",
  details: {},
  contributor,
  observed_at: new Date(minute * 60_000).toISOString(),
  submitted_at: new Date(minute * 60_000).toISOString(),
  distance_to_stop_m: null,
  withdrawn_at: null,
  replay: null,
  ...extra,
});
const flag = (report_ids: string[], flagged_by = "z", reviewed_at: string | null = null): MisuseFlag => ({
  id: `f-${report_ids}`,
  event_id: "e",
  report_ids,
  reason: "false",
  flagged_by,
  created_at: "",
  reviewed_at,
});

describe("review queue", () => {
  it("queues five similar reports within ten minutes, not five spread out", () => {
    const burst = [0, 2, 4, 6, 8].map((m) => report(`b${m}`, "fast", m));
    const slow = [0, 20, 40, 60, 80].map((m) => report(`s${m}`, "slow", m));
    const queue = reviewQueue([...burst, ...slow], []);
    assert.deepEqual(queue.map((item) => item.contributor), ["fast"]);
    assert.equal(queue[0].burst, 5);
  });
  it("queues flagged accounts until the flag is reviewed, and ignores self-flags", () => {
    const reports = [report("r1", "a", 0)];
    assert.equal(reviewQueue(reports, [flag(["r1"])])[0].flags.false, 1);
    assert.equal(reviewQueue(reports, [flag(["r1"], "z", "2026-01-01")]).length, 0);
    assert.equal(reviewQueue(reports, [flag(["r1"], "a")]).length, 0);
  });
  it("leaves pilot test reports out", () => {
    assert.equal(reviewQueue([0, 1, 2, 3, 4].map((m) => report(`t${m}`, "t", m, { test: { ref: null } })), []).length, 0);
  });
});
