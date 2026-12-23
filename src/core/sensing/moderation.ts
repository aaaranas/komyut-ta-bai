import { MODERATION_POLICY } from "@/core/sensing/policy";
import type { MisuseFlag, Report } from "@/core/sensing/types";

export interface ReviewItem {
  contributor: string;
  /** Most similar reports sent within the burst window. */
  burst: number;
  flags: { false: number; harmful: number };
  report_ids: string[];
}

/** The largest number of same-category reports inside any burst window. */
export function largestBurst(reports: readonly Report[]): Report[] {
  const window = MODERATION_POLICY.burst.window_mins * 60_000;
  let best: Report[] = [];
  const byCategory = new Map<string, Report[]>();
  for (const report of reports) byCategory.set(report.category, [...(byCategory.get(report.category) ?? []), report]);
  for (const group of byCategory.values()) {
    const sorted = group.sort((a, b) => a.submitted_at.localeCompare(b.submitted_at));
    let start = 0;
    for (let end = 0; end < sorted.length; end++) {
      while (new Date(sorted[end].submitted_at).getTime() - new Date(sorted[start].submitted_at).getTime() > window) start++;
      if (end - start + 1 > best.length) best = sorted.slice(start, end + 1);
    }
  }
  return best;
}

/**
 * Accounts queued for the researcher: bursts of similar reports, or reports
 * other users flagged. Nothing here changes an event; the researcher may
 * suspend an account but never approves individual reports.
 */
export function reviewQueue(reports: readonly Report[], flags: readonly MisuseFlag[]): ReviewItem[] {
  const byContributor = new Map<string, Report[]>();
  for (const report of reports) {
    if (report.test || report.replay) continue;
    byContributor.set(report.contributor, [...(byContributor.get(report.contributor) ?? []), report]);
  }
  const openFlags = flags.filter((flag) => flag.reviewed_at === null);
  const queue: ReviewItem[] = [];
  for (const [contributor, own] of byContributor) {
    const ids = new Set(own.map((report) => report.id));
    const against = openFlags.filter((flag) => flag.flagged_by !== contributor && flag.report_ids.some((id) => ids.has(id)));
    const burst = largestBurst(own);
    if (burst.length < MODERATION_POLICY.burst.reports && against.length === 0) continue;
    queue.push({
      contributor,
      burst: burst.length,
      flags: {
        false: against.filter((flag) => flag.reason === "false").length,
        harmful: against.filter((flag) => flag.reason === "harmful").length,
      },
      report_ids: [
        ...new Set([
          ...(burst.length >= MODERATION_POLICY.burst.reports ? burst.map((report) => report.id) : []),
          ...against.flatMap((flag) => flag.report_ids.filter((id) => ids.has(id))),
        ]),
      ],
    });
  }
  return queue.sort((a, b) => b.flags.harmful - a.flags.harmful || b.flags.false - a.flags.false || b.burst - a.burst);
}
