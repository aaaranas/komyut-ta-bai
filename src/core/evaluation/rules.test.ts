import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { toCsv } from "@/core/evaluation/csv";
import { runLabeledTest, sensitivityAnalysis } from "@/core/evaluation/labeled-test";
import { compareRules, estimateAccuracy, propagationStats, type FieldValidation } from "@/core/evaluation/metrics";
import { confidenceAdmitted, countOnlyAdmitted } from "@/core/evaluation/rules";
import { deriveEvents, reportEvidence } from "@/core/sensing/events";
import type { Report, ReportLabel } from "@/core/sensing/types";

const NOW = new Date("2026-11-23T08:00:00Z");
const ago = (mins: number) => new Date(NOW.getTime() - mins * 60_000).toISOString();

function report(id: string, contributor: string, stop: string, extra: Partial<Report> = {}): Report {
  return {
    id,
    category: "flooding",
    kind: "observation",
    stop_id: stop,
    route_id: null,
    details: { flood_level: "passable" },
    contributor,
    observed_at: ago(5),
    submitted_at: ago(5),
    distance_to_stop_m: null,
    withdrawn_at: null,
    replay: null,
    ...extra,
  };
}
const label = (id: string, truth: boolean, split: "dev" | "test" = "dev"): ReportLabel => ({
  report_id: id,
  label: truth ? "true" : "false",
  basis: "field_observation",
  labeled_at: ago(0),
  split,
});

describe("count-only rule", () => {
  it("publishes once two distinct accounts agree, regardless of reputation or location", () => {
    const reports = [
      report("a1", "u1", "A"),
      report("a2", "u1", "A"), // same account twice: still one source
      report("b1", "u1", "B"),
      report("b2", "u2", "B"),
    ];
    const admitted = countOnlyAdmitted(reportEvidence(reports), NOW);
    assert.deepEqual([...admitted].sort(), ["b1", "b2"]);
  });
});

describe("rule comparison", () => {
  // Hand-made table, reputations held. A: one reliable contributor (C = 0.9 e^(−5/90) ≈ 0.85: the confidence
  // rule admits, count-only rejects). B: two new contributors (C ≈ 0.72: both admit). C: two unreliable
  // contributors (each 0.2, so C ≈ 0.34: the confidence rule rejects; count-only admits).
  const reports = [
    report("A1", "good", "A"),
    report("B1", "u2", "B"),
    report("B2", "u3", "B"),
    report("C1", "bad1", "C"),
    report("C2", "bad2", "C"),
  ];
  const rep = (score: number) => ({ score, positive: 0, negative: 0 });
  const evidence = reportEvidence(reports);
  const events = deriveEvents(evidence, NOW, {
    freeze: true,
    initial: new Map([["good", rep(0.9)], ["bad1", rep(0.2)], ["bad2", rep(0.2)]]),
  });

  it("scores both rules on the same labels and tests their disagreements", () => {
    const labels = [label("A1", true), label("B1", true), label("B2", true), label("C1", false), label("C2", false)];
    const result = compareRules(reports, labels, confidenceAdmitted(events), countOnlyAdmitted(evidence, NOW));
    assert.equal(result.confidence.true_positive, 3);
    assert.equal(result.confidence.true_negative, 2);
    assert.equal(result.count_only.false_positive, 2);
    assert.equal(result.count_only.false_negative, 1);
    assert.equal(result.disagreements, 3);
    assert.equal(result.mcnemar.b, 3);
    assert.equal(result.mcnemar.c, 0);
    assert.equal(result.mcnemar.p, 0.25); // exact: 2 · 0.5³
    assert.equal(result.confidence.false_admission.value, 0);
    assert.equal(result.count_only.false_admission.value, 1);
    assert.ok(result.count_only.false_admission.ci!.lower > 0.3);
  });

  it("keeps the dev and test sets apart", () => {
    const labels = [label("A1", true, "test"), label("B1", true), label("B2", true)];
    const dev = compareRules(reports, labels, confidenceAdmitted(events), countOnlyAdmitted(evidence, NOW), "dev");
    const test = compareRules(reports, labels, confidenceAdmitted(events), countOnlyAdmitted(evidence, NOW), "test");
    assert.equal(dev.confidence.labeled, 2);
    assert.equal(test.confidence.labeled, 1);
  });
});

describe("propagation", () => {
  it("measures source time to the first route response, excluding replays", () => {
    const events = deriveEvents(reportEvidence([report("B1", "u2", "B"), report("B2", "u3", "B")]), NOW);
    const [event] = events;
    const stats = propagationStats(events, [{ event_id: event.id, source_at: ago(5), first_route_response_at: ago(3) }]);
    assert.equal(stats.median_mins, 2);
    assert.equal(stats.p90_mins, 2);
    const replayed = propagationStats([{ ...event, replay: true }], []);
    assert.equal(replayed.events, 0);
  });
});

describe("CSV", () => {
  it("quotes fields, doubles quotes, and defuses spreadsheet formulas", () => {
    const csv = toCsv([{ a: 'say "hi", ok', b: "=SUM(A1)", c: 1.23456, d: null }], ["a", "b", "c", "d"]);
    assert.equal(csv, 'a,b,c,d\r\n"say ""hi"", ok",\'=SUM(A1),1.235,\r\n');
  });
});

describe("labeled-report test", () => {
  const pilot = (id: string, who: string, stop: string) => report(id, who, stop, { test: { ref: id } });
  const warm = (who: string, accurate: number, total: number) =>
    Array.from({ length: total }, (_, i) => ({ report: pilot(`w-${who}-${i}`, who, `W${who}${i}`), truth: i < accurate }));
  const warmup = [...warm("good", 8, 8), ...warm("bad1", 1, 8), ...warm("bad2", 1, 8)];
  const tests = [pilot("T1", "good", "A"), pilot("T2", "bad1", "C"), pilot("T3", "bad2", "C")];
  const reports = [...warmup.map((w) => w.report), ...tests];
  const labels: ReportLabel[] = [
    ...warmup.map((w) => ({ ...label(w.report.id, w.truth), split: "warmup" as const })),
    label("T1", true, "test"),
    label("T2", false, "test"),
    label("T3", false, "test"),
  ];

  it("sets reputations to 0.90 and 0.20 in the warm-up, then holds them", () => {
    const result = runLabeledTest(reports, labels, NOW);
    assert.ok(Math.abs(result.reputations.get("good")!.score - 0.9) < 1e-9);
    assert.ok(Math.abs(result.reputations.get("bad1")!.score - 0.2) < 1e-9);
    assert.equal(result.test.confidence.labeled, 3, "warm-up reports are not scored");
    assert.equal(result.test.confidence.false_admission.value, 0);
    assert.equal(result.test.count_only.false_admission.value, 1);
    assert.equal(result.test.count_only.false_rejection.value, 1);
  });

  it("runs the sensitivity analysis on development labels only", () => {
    const rows = sensitivityAnalysis(reports, labels, NOW);
    assert.ok(rows.every((row) => row.labeled === 0));
    assert.equal(rows.filter((row) => row.chosen).length, 7, "every chosen value is on the grid");
  });
});

describe("accuracy", () => {
  it("reports the median improvement and the share of replaced segments", () => {
    const ride = (id: string, observed: number, baseline: number, enriched: number): FieldValidation => ({
      id, origin_id: "a", destination_id: "b", depart_at: "2026-11-23T08:00", condition: "baseline",
      observed_mins: observed, baseline_mins: baseline, enriched_mins: enriched, recorded_at: "", segments_total: 4, segments_replaced: 1,
    });
    // Errors: baseline 10, 6, 2; enriched 4, 5, 2. Differences 6, 1, 0 → median 1, two nonzero pairs.
    const all = estimateAccuracy([ride("1", 40, 30, 36), ride("2", 50, 44, 45), ride("3", 20, 18, 22)]).find((s) => s.condition === "all")!;
    assert.equal(all.median_difference, 1);
    assert.equal(all.wilcoxon.n, 2);
    assert.equal(all.baseline_mae, 6);
    assert.equal(all.replaced_share, 0.25);
  });
});
