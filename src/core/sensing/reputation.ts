import { DEFAULT_PARAMS } from "@/core/sensing/policy";
import type { Report, ReportLabel, Reputation } from "@/core/sensing/types";

/**
 * Beta reputation (Jøsang & Ismail, 2002), Equation 1: with r accurate and s
 * inaccurate reports, R = (r + 1) / (r + s + 2). A contributor with no
 * history scores 0.5 and is not assumed unreliable.
 */
export function betaReputation(positive: number, negative: number): number {
  return (positive + 1) / (positive + negative + 2);
}

export const NEW_CONTRIBUTOR: Reputation = { score: 0.5, positive: 0, negative: 0 };

/** One resolved outcome: both counts are first multiplied by λ, then the matching one gains 1. */
export function updateReputation(
  current: Reputation,
  accurate: boolean,
  forgetting: number = DEFAULT_PARAMS.forgetting
): Reputation {
  const positive = current.positive * forgetting + (accurate ? 1 : 0);
  const negative = current.negative * forgetting + (accurate ? 0 : 1);
  return { positive, negative, score: betaReputation(positive, negative) };
}

/**
 * Reputations after the warm-up phase of the labeled-report test, where every
 * report has a known outcome. In the live system reputations change only when
 * an event closes (see `runPipeline`); researcher labels never touch them.
 */
export function warmupReputations(
  reports: readonly Report[],
  labels: readonly ReportLabel[],
  forgetting: number = DEFAULT_PARAMS.forgetting
): Map<string, Reputation> {
  const labelOf = new Map(labels.filter((label) => label.split === "warmup").map((label) => [label.report_id, label.label]));
  const reputations = new Map<string, Reputation>();
  for (const report of [...reports].sort((a, b) => a.submitted_at.localeCompare(b.submitted_at))) {
    const label = labelOf.get(report.id);
    if (label !== "true" && label !== "false") continue;
    const current = reputations.get(report.contributor) ?? NEW_CONTRIBUTOR;
    reputations.set(report.contributor, updateReputation(current, label === "true", forgetting));
  }
  return reputations;
}
