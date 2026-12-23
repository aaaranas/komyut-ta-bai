import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { verificationMetrics } from "@/core/evaluation/metrics";
import { officialEvidence } from "@/core/hazards/interpret";
import type { OfficialObservation } from "@/core/hazards/types";
import { eventEffect } from "@/core/sensing/effects";
import { deriveEvents, reportEvidence, runPipeline } from "@/core/sensing/events";
import type { Report } from "@/core/sensing/types";

const NOW = new Date("2026-10-19T08:00:00Z");
const minutesAgo = (m: number) => new Date(NOW.getTime() - m * 60_000).toISOString();

let counter = 0;
function report(mins: number, overrides: Partial<Report> = {}): Report {
  counter += 1;
  return {
    id: `r${String(counter).padStart(3, "0")}`,
    category: "flooding",
    kind: "observation",
    stop_id: "S",
    route_id: null,
    details: { flood_level: "impassable" },
    contributor: `c${counter}`,
    observed_at: minutesAgo(mins),
    submitted_at: minutesAgo(mins),
    distance_to_stop_m: 50,
    withdrawn_at: null,
    replay: null,
    ...overrides,
  };
}
const clear = (mins: number, overrides: Partial<Report> = {}) => report(mins, { kind: "clearance", details: {}, ...overrides });
const events = (reports: Report[], now = NOW) => deriveEvents(reportEvidence(reports), now);
const context = { getRoute: () => undefined, headwayOf: () => 10 };

describe("verification", () => {
  it("holds a single new contributor and changes nothing", () => {
    const [event] = events([report(0)]);
    assert.equal(event.status, "pending");
    assert.equal(event.published_at, null);
    assert.equal(eventEffect(event, context), null);
  });

  it("publishes once a second account agrees, stamped at that arrival", () => {
    const [event] = events([report(10), report(4)]);
    assert.equal(event.status, "published");
    assert.equal(event.published_at, minutesAgo(4));
  });

  it("counts each account once, however many reports it sends", () => {
    const [event] = events([0, 1, 2, 3].map((m) => report(m, { contributor: "same" })));
    assert.equal(event.independent_sources, 1);
    assert.equal(event.status, "pending");
  });

  it("counts a 'Yes' to a prompt as a full supporting report", () => {
    const [observed] = events([report(1), report(0)]);
    const [confirmed] = events([report(1), report(0, { kind: "confirmation" })]);
    assert.equal(confirmed.confidence, observed.confidence);
    assert.equal(confirmed.confirmations, 1);
  });

  it("needs four new contributors to close a road", () => {
    assert.equal(events([report(0), report(0), report(0)])[0].blocking, false);
    const [event] = events([report(0), report(0), report(0), report(0)]);
    assert.equal(event.blocking, true);
    assert.equal(eventEffect(event, context)?.kind, "closure");
  });

  it("holds a confirmed closure past its decay until someone clears it", () => {
    const closure = [0, 1, 2, 3].map((i) => report(7 * 60 - i / 10));
    const [kept] = events(closure);
    assert.equal(kept.status, "published");
    assert.equal(kept.blocking, true);
    // The old evidence has decayed to almost nothing, so two fresh clearances lead by δ.
    const [cleared] = events([...closure, clear(1), clear(0)]);
    assert.equal(cleared.status, "cleared");
    assert.equal(cleared.blocking, false);
  });

  it("lets full-vehicle reports fade within half an hour", () => {
    const full = { category: "full_vehicle" as const, route_id: "R", details: {} };
    assert.equal(events([report(30, full), report(29, full)])[0].status, "expired");
  });

  it("does not merge delays on different services", () => {
    const delay = (route_id: string) => report(5, { category: "delay", route_id, details: { delay_mins: 15 } });
    assert.equal(events([delay("R1"), delay("R2")]).length, 2);
  });

  it("ignores withdrawn reports and clearances about nothing", () => {
    assert.equal(events([report(5, { withdrawn_at: minutesAgo(1) })]).length, 0);
    assert.equal(events([clear(5)]).length, 0);
  });

  it("starts a new event after the previous one was cleared", () => {
    const list = events([report(60), report(59), clear(40), clear(39), clear(38), clear(37), report(2), report(1)]);
    assert.deepEqual(list.map((event) => event.status), ["cleared", "published"]);
  });

  it("is deterministic whatever order the log is read in", () => {
    const log = [report(20), report(12), clear(8), report(3), clear(1)];
    assert.deepEqual(events(log), events([...log].reverse()));
  });
});

describe("reputation in the live system", () => {
  const reputations = (reports: Report[]) => runPipeline(reportEvidence(reports), NOW).reputations;

  it("rewards corroborated reports only after the event closes", () => {
    const pair = (mins: number) => [report(mins, { contributor: "a" }), report(mins, { contributor: "b" })];
    assert.equal(reputations(pair(5)).size, 0, "still open");
    const after = reputations(pair(6 * 60));
    assert.ok(Math.abs(after.get("a")!.score - 2 / 3) < 1e-9);
    assert.ok(Math.abs(after.get("b")!.score - 2 / 3) < 1e-9);
  });

  it("does not punish a report nobody confirmed", () => {
    assert.equal(reputations([report(12 * 60, { contributor: "alone" })]).size, 0);
  });

  it("does not punish an accurate report when the condition later clears", () => {
    const { reputations: after } = runPipeline(
      reportEvidence([
        report(120, { contributor: "a" }),
        report(119, { contributor: "b" }),
        clear(20, { contributor: "x" }),
        clear(19, { contributor: "y" }),
      ]),
      NOW
    );
    assert.ok(after.get("a")!.score > 0.5);
    assert.ok(after.get("x")!.score > 0.5);
  });
});

describe("official evidence", () => {
  const stops = [{ id: "S", name: "S", lat: 10.3, lng: 123.9, municipality: "T", type: "street_stop" as const }];
  const reading = (id: string, value: number, mins = 0): OfficialObservation => ({
    id,
    source: "dost_asti",
    kind: "sensor_reading",
    title: "Water level",
    summary: "",
    area: { label: "S", lat: 10.3, lng: 123.9, radius_km: 0.5 },
    reading: { metric: "water_level_m", value, threshold: 1 },
    observed_at: minutesAgo(mins),
    valid_until: null,
    connection: "manual",
    replay: null,
  });
  const official = (observations: OfficialObservation[]) => deriveEvents(officialEvidence(observations, stops, NOW), NOW);

  it("publishes one reading at the fixed R_off but never closes a road alone", () => {
    const [event] = official([reading("o1", 2)]);
    assert.ok(Math.abs(event.confidence - 0.9) < 1e-9);
    assert.equal(event.status, "published");
    assert.equal(event.blocking, false);
  });

  it("counts repeated readings from one station as one source", () => {
    assert.equal(official([reading("o1", 2), reading("o2", 2)])[0].independent_sources, 1);
  });

  it("ignores readings below threshold and past their validity", () => {
    assert.equal(official([reading("o1", 0.5)]).length, 0);
    assert.notEqual(official([reading("o1", 2, 61)])[0]?.status, "published");
  });
});

describe("verification metrics", () => {
  it("counts false admissions and false rejections", () => {
    const admitted = [report(0), report(0)];
    const rejected = report(0, { stop_id: "T" });
    const label = (id: string, value: "true" | "false") => ({
      report_id: id,
      label: value,
      basis: "controlled_scenario" as const,
      labeled_at: NOW.toISOString(),
    });
    const all = [...admitted, rejected];
    const metrics = verificationMetrics(all, [label(admitted[0].id, "false"), label(admitted[1].id, "false"), label(rejected.id, "true")], events(all));
    assert.equal(metrics.false_positive, 2);
    assert.equal(metrics.false_negative, 1);
    assert.equal(metrics.precision, 0);
  });
});
