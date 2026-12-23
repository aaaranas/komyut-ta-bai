import { CATEGORY_POLICY, MODERATION_POLICY } from "@/core/sensing/policy";
import { NEW_CONTRIBUTOR } from "@/core/sensing/reputation";
import {
  REPORT_CATEGORIES,
  type EventStatus,
  type Report,
  type ReportCategory,
  type ReportDetails,
  type ReportKind,
} from "@/core/sensing/types";
import { getRoute, getStop, scopedStops, stopInScope } from "@/core/transit/catalog";
import { haversineKm, nearest } from "@/core/transit/geo";
import { recordConsent, requireConsent } from "@/server/consent";
import { HttpError, newId } from "@/server/http";
import { ensurePseudonym, eraseIdentity } from "@/server/identity";
import { evaluateSensing, invalidateSnapshot } from "@/server/sensing";
import { store, type Database } from "@/server/store";
import { finite, oneOf, trimmed } from "@/server/validation";

const KINDS: readonly ReportKind[] = ["observation", "confirmation", "clearance"];
const MAX_REPORT_AGE_MINS = 6 * 60;
/** Location fixes worse than this cannot say whether the reporter is on site. */
const MAX_USEFUL_ACCURACY_M = 1000;
/** A reporter farther than this from every Metro Cebu stop is outside the study area. */
const OUTSIDE_AREA_KM = 5;

function parseDetails(category: ReportCategory, kind: ReportKind, raw: unknown): ReportDetails {
  if (kind === "clearance") return {};
  const details = (raw ?? {}) as Record<string, unknown>;
  switch (category) {
    case "delay": {
      const minutes = finite(details.delay_mins) ? Math.round(details.delay_mins) : 10;
      if (minutes < 1 || minutes > 180) throw new HttpError(400, "Delay must be 1–180 minutes.");
      return { delay_mins: minutes };
    }
    case "flooding":
      if (!oneOf(details.flood_level, ["passable", "impassable"] as const)) {
        throw new HttpError(400, "Say whether vehicles can still pass.");
      }
      return { flood_level: details.flood_level };
    case "road_disruption":
      if (!oneOf(details.road_status, ["slow", "closed"] as const)) {
        throw new HttpError(400, "Say whether the road is slow or closed.");
      }
      return { road_status: details.road_status };
    case "full_vehicle":
      return {};
  }
}

/**
 * Reduces a shared location to the distance from the reported stop (10 m
 * steps). Coordinates are discarded here and never stored.
 */
function distanceToStop(raw: unknown, stop: { lat: number; lng: number }): number | null {
  if (!raw || typeof raw !== "object") return null;
  const { lat, lng, accuracy_m } = raw as Record<string, unknown>;
  if (!finite(lat) || !finite(lng)) return null;
  if (finite(accuracy_m) && accuracy_m > MAX_USEFUL_ACCURACY_M) return null;
  if ((nearest({ lat, lng }, scopedStops(), 1)[0]?.km ?? Infinity) > OUTSIDE_AREA_KM) {
    throw new HttpError(400, "Your location is outside Metro Cebu, so this report can't be accepted.");
  }
  return Math.round((haversineKm({ lat, lng }, stop) * 1000) / 10) * 10;
}

export function parseReport(body: Record<string, unknown>, contributor: string, now: Date): Report {
  if (!oneOf(body.category, REPORT_CATEGORIES)) throw new HttpError(400, "Unknown report category.");
  const category = body.category;
  const kind = body.kind === undefined ? "observation" : body.kind;
  if (!oneOf(kind, KINDS)) throw new HttpError(400, "Unknown report kind.");

  const stop = typeof body.stop_id === "string" ? getStop(body.stop_id) : undefined;
  if (!stop) throw new HttpError(400, "Pick the stop where this is happening.");
  if (!stopInScope(stop.id)) throw new HttpError(400, "That stop is outside Metro Cebu.");

  const routeId = typeof body.route_id === "string" && body.route_id !== "" ? body.route_id : null;
  if (routeId) {
    const route = getRoute(routeId);
    if (!route || !route.stop_ids.includes(stop.id)) {
      throw new HttpError(400, "That ride does not stop there.");
    }
  } else if (CATEGORY_POLICY[category].requires_route) {
    throw new HttpError(400, "Pick which ride this is about.");
  }

  const minutesAgo = finite(body.observed_minutes_ago) ? body.observed_minutes_ago : 0;
  if (minutesAgo < 0 || minutesAgo > MAX_REPORT_AGE_MINS) {
    throw new HttpError(400, "Reports must describe the last six hours.");
  }

  return {
    id: newId("r"),
    category,
    kind,
    stop_id: stop.id,
    route_id: CATEGORY_POLICY[category].requires_route ? routeId : null,
    details: parseDetails(category, kind, body.details),
    contributor,
    observed_at: new Date(now.getTime() - minutesAgo * 60_000).toISOString(),
    submitted_at: now.toISOString(),
    distance_to_stop_m: distanceToStop(body.location, stop),
    withdrawn_at: null,
    replay: null,
  };
}

export interface ReportReceipt {
  report: Report;
  event_status: EventStatus | "withdrawn";
  event_id: string | null;
  confidence: number | null;
}

function receiptFor(db: Readonly<Database>, report: Report, now: Date): ReportReceipt {
  if (report.withdrawn_at) {
    return { report, event_status: "withdrawn", event_id: null, confidence: null };
  }
  const event = evaluateSensing(db, now).events.find((e) => e.evidence_ids.includes(report.id));
  return {
    report,
    event_status: event?.status ?? "pending",
    event_id: event?.id ?? null,
    confidence: event?.confidence ?? null,
  };
}

/** Refuses contributions from an account the researcher has suspended. */
export function requireActiveAccount(db: Readonly<Database>, contributor: string): void {
  if (db.suspensions.some((suspension) => suspension.contributor === contributor)) {
    throw new HttpError(403, "This account is suspended from contributing. You can still plan trips.");
  }
}

export async function submitReport(body: Record<string, unknown>, contributor: string): Promise<ReportReceipt> {
  const now = new Date();
  const consent = requireConsent(body.consent, "reporting");
  const report = parseReport(body, contributor, now);
  const receipt = await store.write((db) => {
    requireActiveAccount(db, contributor);
    const { reports, window_mins } = MODERATION_POLICY.rate_limit;
    const since = now.getTime() - window_mins * 60_000;
    const recent = db.reports.filter((r) => r.contributor === contributor && new Date(r.submitted_at).getTime() >= since);
    if (recent.length >= reports) {
      throw new HttpError(429, "Too many reports in a short time. Please wait a few minutes.");
    }
    ensurePseudonym(db, contributor);
    recordConsent(db, contributor, consent);
    if (db.testers.some((tester) => tester.contributor === contributor)) {
      report.test = { ref: trimmed(body.test_ref, 40) || null };
    }
    db.reports.push(report);
    return receiptFor(db, report, now);
  });
  invalidateSnapshot();
  return receipt;
}

export async function withdrawReport(reportId: string, contributor: string): Promise<ReportReceipt> {
  const now = new Date();
  const receipt = await store.write((db) => {
    const report = db.reports.find((r) => r.id === reportId);
    if (!report || report.contributor !== contributor) throw new HttpError(404, "Report not found.");
    report.withdrawn_at ??= now.toISOString();
    return receiptFor(db, report, now);
  });
  invalidateSnapshot();
  return receipt;
}

export async function contributorSummary(contributor: string) {
  const now = new Date();
  return store.read((db) => {
    const { reputations, events } = evaluateSensing(db, now);
    const mine = db.reports
      .filter((report) => report.contributor === contributor)
      .sort((a, b) => b.submitted_at.localeCompare(a.submitted_at));
    const statusOf = (report: Report): ReportReceipt => {
      if (report.withdrawn_at) {
        return { report, event_status: "withdrawn", event_id: null, confidence: null };
      }
      const event = events.find((e) => e.evidence_ids.includes(report.id));
      return {
        report,
        event_status: event?.status ?? (report.test ? "pending" : "expired"),
        event_id: event?.id ?? null,
        confidence: event?.confidence ?? null,
      };
    };
    return {
      contributor,
      nickname: db.pseudonyms.find((p) => p.pseudonym === contributor)?.nickname ?? null,
      suspended: db.suspensions.some((s) => s.contributor === contributor),
      tester: db.testers.some((t) => t.contributor === contributor),
      reputation: reputations.get(contributor) ?? NEW_CONTRIBUTOR,
      reports: mine.map(statusOf),
      ride_segments: db.segments.filter((s) => s.contributor === contributor).length,
    };
  });
}

/** Everything stored about one contributor, for the download button. */
export async function exportContributor(contributor: string) {
  return store.read((db) => {
    const own = <T extends { contributor: string }>(rows: readonly T[]) => rows.filter((row) => row.contributor === contributor);
    const pseudonym = db.pseudonyms.find((p) => p.pseudonym === contributor);
    const account = db.users.find((user) => user.id === pseudonym?.user_id);
    return {
      exported_at: new Date().toISOString(),
      nickname: pseudonym?.nickname ?? null,
      account: account ? { created_at: account.created_at, stored: "Salted hashes of your Google account id and email only." } : null,
      consents: own(db.consents),
      reports: own(db.reports),
      travel_times: own(db.segments),
      rides: own(db.traces),
      route_deviations: own(db.deviations),
      shared_rides: own(db.shared_rides),
      flags_sent: db.flags.filter((flag) => flag.flagged_by === contributor).map(({ event_id, reason, created_at }) => ({ event_id, reason, created_at })),
    };
  });
}

/** Erases every report, label, ride, consent record, and the linked account of a pseudonym. */
export async function eraseContributor(contributor: string) {
  const result = await store.write((db) => {
    const others = <T extends { contributor: string }>(rows: T[]) => rows.filter((row) => row.contributor !== contributor);
    const removed = new Set(db.reports.filter((r) => r.contributor === contributor).map((r) => r.id));
    const segments = db.segments.length;
    db.reports = others(db.reports);
    db.labels = db.labels.filter((label) => !removed.has(label.report_id));
    db.segments = others(db.segments);
    db.traces = others(db.traces);
    db.deviations = others(db.deviations);
    db.shared_rides = others(db.shared_rides);
    db.consents = others(db.consents);
    db.testers = others(db.testers);
    db.flags = db.flags.filter((flag) => flag.flagged_by !== contributor);
    const { account_deleted } = eraseIdentity(db, contributor);
    return { erased_reports: removed.size, erased_segments: segments - db.segments.length, account_deleted };
  });
  invalidateSnapshot();
  return result;
}

/** Queues the accounts behind an event for the researcher; it changes nothing about the event itself. */
export async function flagEvent(eventId: string, body: Record<string, unknown>, contributor: string) {
  const reason = body.reason;
  if (!oneOf(reason, ["false", "harmful"] as const)) throw new HttpError(400, "Say whether it is false or harmful.");
  const now = new Date();
  await store.write((db) => {
    requireActiveAccount(db, contributor);
    const event = evaluateSensing(db, now).events.find((e) => e.id === eventId);
    if (!event) throw new HttpError(404, "That alert is no longer available.");
    if (db.flags.some((flag) => flag.event_id === eventId && flag.flagged_by === contributor)) return;
    const reports = new Set(db.reports.filter((r) => r.kind !== "clearance").map((r) => r.id));
    db.flags.push({
      id: newId("f"),
      event_id: eventId,
      report_ids: event.evidence_ids.filter((id) => reports.has(id)),
      reason,
      flagged_by: contributor,
      created_at: now.toISOString(),
      reviewed_at: null,
    });
  });
  return { flagged: true };
}
