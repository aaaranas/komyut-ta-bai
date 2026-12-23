import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { compileConditions, edgeCost } from "@/core/planner/conditions";
import type { RideEdge } from "@/core/planner/graph";
import { eventEffect } from "@/core/sensing/effects";
import { deriveEvents, reportEvidence, resolveConflict, runPipeline } from "@/core/sensing/events";
import { CATEGORY_POLICY, DEFAULT_PARAMS, EFFECT_ALPHA } from "@/core/sensing/policy";
import { NEW_CONTRIBUTOR, betaReputation, updateReputation } from "@/core/sensing/reputation";
import type { Report, ReportDetails, Reputation } from "@/core/sensing/types";
import type { Route } from "@/core/transit/types";

const NOW = new Date("2026-11-23T08:00:00Z");
const ago = (mins: number) => new Date(NOW.getTime() - mins * 60_000).toISOString();
const close = (actual: number, expected: number, digits = 3) =>
  assert.ok(Math.abs(actual - expected) < 10 ** -digits, `${actual} ≈ ${expected}`);

let n = 0;
function report(details: ReportDetails, observedAgo: number, extra: Partial<Report> = {}): Report {
  n += 1;
  return {
    id: `f${n}`,
    category: "flooding",
    kind: "observation",
    stop_id: "S",
    route_id: null,
    details,
    contributor: `c${n}`,
    observed_at: ago(observedAgo),
    submitted_at: ago(observedAgo),
    distance_to_stop_m: 50,
    withdrawn_at: null,
    replay: null,
    ...extra,
  };
}
const flood = { flood_level: "passable" as const };
const wall = { flood_level: "impassable" as const };
const events = (reports: Report[]) => deriveEvents(reportEvidence(reports), NOW);

const rep = (score: number): Reputation => ({ score, positive: 0, negative: 0 });
/** Events under held reputations, as in the labeled-report test. */
const held = (reports: Report[], scores: Record<string, number>) =>
  deriveEvents(reportEvidence(reports), NOW, {
    freeze: true,
    initial: new Map(Object.entries(scores).map(([id, score]) => [id, rep(score)])),
  });

const ROUTE = { id: "R", mode: "jeepney" } as Route;
const context = { getRoute: () => ROUTE, headwayOf: () => 10 };
const hop: RideEdge = { kind: "ride", from: "S", to: "T", route_id: "R", mode: "jeepney", minutes: 10, km: 1, offset_mins: 0 };

describe("manuscript formulas, hand-calculated", () => {
  it("Equation 1: R = (r + 1) / (r + s + 2)", () => {
    close(betaReputation(3, 1), 4 / 6);
    assert.equal(betaReputation(0, 0), 0.5);
    close(betaReputation(8, 0), 0.9); // reliable tester after warm-up: 9 / 10
    close(betaReputation(1, 7), 0.2); // unreliable tester: 2 / 10
  });

  it("multiplies both counts by λ before each update", () => {
    // λ = 0.5: (0,0) → accurate (1,0) → accurate (1.5,0) → inaccurate (0.75,1). R = 1.75 / 3.75
    const r = [true, true, false].reduce((r, accurate) => updateReputation(r, accurate, 0.5), NEW_CONTRIBUTOR);
    close(r.positive, 0.75);
    close(r.negative, 1);
    close(r.score, 1.75 / 3.75);
  });

  it("Equation 2: S decays with e^(−Δt/τ)", () => {
    const [event] = events([report(flood, 90)]); // τ(flooding) = 90 min, so one e-folding
    close(event.support, 0.5 * Math.exp(-1)); // 0.184
    assert.equal(CATEGORY_POLICY.flooding.tau_mins, 90);
  });

  it("Equation 3: C = 1 − ∏(1 − Rᵢ e^(−Δt/τ))", () => {
    const [event] = events([report(flood, 0), report(flood, 0)]);
    close(event.confidence, 0.75); // 1 − 0.5²
    assert.equal(event.status, "published");
  });

  it("reproduces the decision table (θ_pub between 0.36 and 0.90)", () => {
    const decide = (...scores: number[]) => {
      const reports = scores.map(() => report(flood, 0));
      const [event] = held(reports, Object.fromEntries(reports.map((r, i) => [r.contributor, scores[i]])));
      return event;
    };
    close(decide(0.9, 0.9).confidence, 0.99);
    assert.equal(decide(0.9, 0.9).status, "published");
    close(decide(0.9).confidence, 0.9);
    assert.equal(decide(0.9).status, "published");
    close(decide(0.2, 0.2).confidence, 0.36);
    assert.equal(decide(0.2, 0.2).status, "pending");
    assert.equal(decide(0.2).status, "pending");
  });

  it("publishes at θ_pub and expires only below θ_exp (no flicker)", () => {
    assert.ok(DEFAULT_PARAMS.expire < DEFAULT_PARAMS.publish);
    // Two new contributors at the same age t: C = 1 − (1 − 0.5 e^(−t/90))².
    const at = (t: number) => 1 - (1 - 0.5 * Math.exp(-t / 90)) ** 2;
    close(at(60), 0.448);
    const [fading] = events([report(flood, 60), report(flood, 60)]);
    close(fading.confidence, at(60));
    assert.equal(fading.status, "published", "below θ_pub but above θ_exp, so still shown");
    assert.ok(at(110) < 0.3); // 0.273
    const [gone] = events([report(flood, 110), report(flood, 110)]);
    assert.equal(gone.status, "expired");
    // Arriving late at the same age, the pair never reaches θ_pub.
    const [late] = events([report(flood, 60, { submitted_at: ago(0) }), report(flood, 60, { submitted_at: ago(0) })]);
    assert.equal(late.status, "pending");
    assert.equal(late.published_at, null);
  });

  it("Equation 4: w(e) = w₀(e) · (1 + αₖ · C), never below w₀", () => {
    const [event] = events([report(flood, 0), report(flood, 0)]);
    const cost = edgeCost(hop, compileConditions([eventEffect(event, context)!]))!;
    close(cost.minutes, 10 * (1 + EFFECT_ALPHA.flooding.passable * 0.75)); // 12.25
    assert.ok(cost.minutes >= hop.minutes);
  });

  it("w(e) = ∞ only for an impassable event with C ≥ θ_block", () => {
    const four = events([0, 0, 0, 0].map((t) => report(wall, t)));
    close(four[0].confidence, 0.9375); // 1 − 0.5⁴ ≥ 0.92
    assert.ok(four[0].blocking);
    assert.equal(edgeCost(hop, compileConditions([eventEffect(four[0], context)!])), null);

    const two = events([report(wall, 0), report(wall, 0)]);
    assert.ok(!two[0].blocking, "0.75 < θ_block");
    close(edgeCost(hop, compileConditions([eventEffect(two[0], context)!]))!.minutes, 10 * (1 + 0.75)); // 17.5
  });

  it("delays and full vehicles add C × their own severity", () => {
    const base = { ...events([report(flood, 0), report(flood, 0)])[0], route_id: "R" };
    const delay = eventEffect({ ...base, category: "delay", details: { delay_mins: 20 } }, context)!;
    assert.equal(delay.kind === "slowdown" && delay.added_mins, 15); // 0.75 × 20
    const full = eventEffect({ ...base, category: "full_vehicle", details: {} }, context)!;
    assert.equal(full.kind === "boarding_wait" && full.added_mins, 7.5); // 0.75 × one 10-minute headway
  });
});

describe("conflict rule, hand-calculated", () => {
  it("needs a lead of δ = 0.5", () => {
    assert.equal(resolveConflict(0.5, 1.8, 0.5), "clear"); // lead 1.30
    assert.equal(resolveConflict(0.5, 0.9, 0.5), "unresolved"); // lead 0.40
    assert.equal(resolveConflict(1, 0.5, 0.5), "support"); // lead exactly δ
  });

  it("two reliable 'clear' reports beat one new flood report: nothing is published", () => {
    const reports = [
      report(flood, 0, { contributor: "new" }),
      report({}, 0, { contributor: "a", kind: "clearance" }),
      report({}, 0, { contributor: "b", kind: "clearance" }),
    ];
    const [event] = held(reports, { new: 0.5, a: 0.9, b: 0.9 });
    close(event.opposition, 1.8);
    close(event.support, 0.5);
    assert.equal(event.status, "cleared");
    assert.equal(event.published_at, null);
  });

  it("one reliable 'clear' against one new flood report stays pending and changes no route", () => {
    const reports = [report(flood, 0, { contributor: "new" }), report({}, 0, { contributor: "a", kind: "clearance" })];
    const [event] = held(reports, { new: 0.5, a: 0.9 });
    assert.equal(event.status, "pending");
    assert.ok(event.contested);
    assert.equal(eventEffect(event, context), null);
  });

  it("updates reputations once, when the event closes, from the side that led", () => {
    const reports = [
      report(flood, 10, { contributor: "wrong" }),
      report({}, 5, { contributor: "a", kind: "clearance" }),
      report({}, 4, { contributor: "b", kind: "clearance" }),
    ];
    const { reputations } = runPipeline(reportEvidence(reports), NOW, {
      initial: new Map([["wrong", NEW_CONTRIBUTOR], ["a", rep(0.9)], ["b", rep(0.9)]]),
    });
    close(reputations.get("wrong")!.score, 1 / 3); // (0 + 1) / (0 + 1 + 2)
    close(reputations.get("a")!.score, 2 / 3); // one accurate outcome from (0, 0)
  });
});
