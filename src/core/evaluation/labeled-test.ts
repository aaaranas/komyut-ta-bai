import { compareRules, type RuleComparison } from "@/core/evaluation/metrics";
import { confidenceAdmitted, countOnlyAdmitted } from "@/core/evaluation/rules";
import { reportEvidence, runPipeline } from "@/core/sensing/events";
import { DEFAULT_PARAMS, type SensingParams } from "@/core/sensing/policy";
import { warmupReputations } from "@/core/sensing/reputation";
import type { Report, ReportLabel, Reputation } from "@/core/sensing/types";

export interface LabeledTestResult {
  /** Reputation of each tester after the warm-up, held for the rest of the test. */
  reputations: Map<string, Reputation>;
  dev: RuleComparison;
  test: RuleComparison;
}

/** Closed-pilot events decided under reputations held at their warm-up values. */
export function labeledTestEvents(
  reports: readonly Report[],
  labels: readonly ReportLabel[],
  now: Date,
  params: SensingParams = DEFAULT_PARAMS
) {
  const pilot = reports.filter((report) => report.test);
  const warmup = new Set(labels.filter((label) => label.split === "warmup").map((label) => label.report_id));
  const reputations = warmupReputations(pilot, labels, params.forgetting);
  const scored = pilot.filter((report) => !warmup.has(report.id));
  const evidence = reportEvidence(scored);
  const { events } = runPipeline(evidence, now, { params, initial: reputations, freeze: true });
  return { scored, evidence, events, reputations };
}

/**
 * The labeled-report test (Section 3.6): warm-up reports with known outcomes
 * set each tester's reputation, reputations are then held, and both rules
 * decide the remaining closed-pilot reports.
 */
export function runLabeledTest(
  reports: readonly Report[],
  labels: readonly ReportLabel[],
  now: Date,
  params: SensingParams = DEFAULT_PARAMS
): LabeledTestResult {
  const { scored, evidence, events, reputations } = labeledTestEvents(reports, labels, now, params);
  const compare = (split: "dev" | "test") =>
    compareRules(scored, labels, confidenceAdmitted(events), countOnlyAdmitted(evidence, now), split);
  return { reputations, dev: compare("dev"), test: compare("test") };
}

/** Values tried for each parameter, one at a time, on the development set. */
export const SENSITIVITY_GRID: Record<keyof SensingParams, readonly number[]> = {
  publish: [0.5, 0.6, 0.7, 0.75, 0.8, 0.9],
  expire: [0.1, 0.2, 0.3, 0.4, 0.5],
  block: [0.8, 0.85, 0.9, 0.92, 0.95],
  margin: [0.25, 0.4, 0.5, 0.6, 0.75],
  forgetting: [0.8, 0.9, 0.95, 0.98, 1],
  official_reputation: [0.7, 0.8, 0.9, 0.95],
  tau_scale: [0.5, 0.75, 1, 1.5, 2],
};

export interface SensitivityRow {
  parameter: keyof SensingParams;
  value: number;
  chosen: boolean;
  labeled: number;
  false_admission: number | null;
  false_rejection: number | null;
}

/** One-at-a-time sensitivity of the confidence rule, on development reports only. */
export function sensitivityAnalysis(
  reports: readonly Report[],
  labels: readonly ReportLabel[],
  now: Date,
  base: SensingParams = DEFAULT_PARAMS
): SensitivityRow[] {
  return (Object.keys(SENSITIVITY_GRID) as (keyof SensingParams)[]).flatMap((parameter) =>
    SENSITIVITY_GRID[parameter].map((value) => {
      const { confidence } = runLabeledTest(reports, labels, now, { ...base, [parameter]: value }).dev;
      return {
        parameter,
        value,
        chosen: base[parameter] === value,
        labeled: confidence.labeled,
        false_admission: confidence.false_admission.value,
        false_rejection: confidence.false_rejection.value,
      };
    })
  );
}
