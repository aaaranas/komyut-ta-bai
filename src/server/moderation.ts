import { reviewQueue } from "@/core/sensing/moderation";
import { flaggedRoutes } from "@/core/sensing/traces";
import { audit } from "@/server/audit";
import { HttpError } from "@/server/http";
import { invalidateSnapshot } from "@/server/sensing";
import { store } from "@/server/store";
import { oneOf, trimmed } from "@/server/validation";

/** Accounts and routes waiting for the researcher. */
export async function moderationOverview() {
  return store.read((db) => {
    const nickname = (id: string) => db.pseudonyms.find((p) => p.pseudonym === id)?.nickname ?? id;
    const suspended = new Set(db.suspensions.map((s) => s.contributor));
    return {
      queue: reviewQueue(db.reports, db.flags).map((item) => ({
        ...item,
        nickname: nickname(item.contributor),
        suspended: suspended.has(item.contributor),
      })),
      suspensions: db.suspensions.map((s) => ({ ...s, nickname: nickname(s.contributor) })),
      testers: db.testers.map((t) => ({ ...t, nickname: nickname(t.contributor) })),
      contributors: db.pseudonyms.map((p) => ({ contributor: p.pseudonym, nickname: p.nickname })),
      routes: flaggedRoutes(db.deviations),
      audit: [...db.audit].sort((a, b) => b.at.localeCompare(a.at)).slice(0, 100),
    };
  });
}

/** Suspends or restores an account, dismisses its flags, or changes its pilot role. */
export async function moderate(body: Record<string, unknown>, actor: string) {
  const { contributor, action } = body;
  const ACTIONS = ["suspend", "restore", "dismiss", "tester_reliable", "tester_unreliable", "tester_remove"] as const;
  if (typeof contributor !== "string" || !oneOf(action, ACTIONS)) throw new HttpError(400, "Choose an account and an action.");
  const now = new Date().toISOString();
  await store.write((db) => {
    const known = db.pseudonyms.some((p) => p.pseudonym === contributor) || db.suspensions.some((s) => s.contributor === contributor);
    if (!known) throw new HttpError(404, "Account not found.");
    const reviewFlags = () => {
      const own = new Set(db.reports.filter((r) => r.contributor === contributor).map((r) => r.id));
      for (const flag of db.flags) if (flag.report_ids.some((id) => own.has(id))) flag.reviewed_at ??= now;
    };
    if (action === "suspend") {
      if (!db.suspensions.some((s) => s.contributor === contributor)) {
        db.suspensions.push({ contributor, reason: trimmed(body.reason, 200) || "Reviewed by the researcher", created_at: now });
      }
      db.shared_rides = db.shared_rides.filter((ride) => ride.contributor !== contributor);
      reviewFlags();
    } else if (action === "restore") {
      db.suspensions = db.suspensions.filter((s) => s.contributor !== contributor);
    } else if (action === "dismiss") {
      reviewFlags();
    } else {
      db.testers = db.testers.filter((t) => t.contributor !== contributor);
      if (action !== "tester_remove") {
        db.testers.push({ contributor, role: action === "tester_reliable" ? "reliable" : "unreliable", added_at: now });
      }
    }
    audit(db, actor, `account.${action}`, contributor);
  });
  invalidateSnapshot();
  return moderationOverview();
}
