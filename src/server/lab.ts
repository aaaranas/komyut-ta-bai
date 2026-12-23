import { toCsv } from "@/core/evaluation/csv";
import {
  estimateAccuracy,
  propagationStats,
  splitOf,
  verificationMetrics,
  type FieldValidation,
} from "@/core/evaluation/metrics";
import { confidenceAdmitted, countOnlyAdmitted } from "@/core/evaluation/rules";
import { labeledTestEvents, runLabeledTest, sensitivityAnalysis } from "@/core/evaluation/labeled-test";
import { SCENARIOS, getScenario, stopMissingRoute, type Scenario } from "@/core/evaluation/scenarios";
import type { HazardSourceId, OfficialKind, OfficialObservation } from "@/core/hazards/types";
import { compileConditions, planJourney } from "@/core/planner";
import { effectsAt } from "@/core/snapshot";
import { reportEvidence } from "@/core/sensing/events";
import type { EvalSplit, EventStatus, LabelBasis, Report, ReportLabel, TruthLabel } from "@/core/sensing/types";
import { getRoute, getStop, routesAt } from "@/core/transit/catalog";
import { cebuDepartureTime, cebuInstant } from "@/core/transit/time";
import { ensureDataset } from "@/server/dataset";
import { HttpError, newId, pseudonymize } from "@/server/http";
import { audit } from "@/server/audit";
import { buildSnapshot, evaluateSensing, invalidateSnapshot } from "@/server/sensing";
import { store } from "@/server/store";
import { oneOf } from "@/server/validation";

const LABELS: readonly TruthLabel[] = ["true", "false", "unknown"];
const SPLITS: readonly EvalSplit[] = ["warmup", "dev", "test"];
const BASES: readonly LabelBasis[] = ["field_observation", "official_record", "controlled_scenario"];
const SOURCES: readonly HazardSourceId[] = ["pagasa", "dost_asti", "phivolcs"];
const OFFICIAL_KINDS: readonly OfficialKind[] = ["advisory", "sensor_reading", "hazard_context"];

/** Replays appear in the live app, so a production deployment must opt in to them. */
export const replaysAllowed = () => process.env.NODE_ENV !== "production" || process.env.KOMYUT_DEMO === "on";

/** Everything the research console shows, evaluated at `now`. */
export async function labOverview() {
  const now = new Date();
  const storage = await store.storageMode();
  return store.read((db) => {
    const { reputations, events } = evaluateSensing(db, now);
    const pilot = runLabeledTest(db.reports, db.labels, now);
    const nickname = (id: string) => db.pseudonyms.find((p) => p.pseudonym === id)?.nickname ?? id;
    const eventOf = new Map(events.flatMap((event) => event.evidence_ids.map((id) => [id, event] as const)));
    return {
      storage,
      now: now.toISOString(),
      replays_allowed: replaysAllowed(),
      scenarios: SCENARIOS.map((scenario) => ({ ...scenario, needs_route_at: needsRouteAt(scenario) })),
      reports: [...db.reports]
        .sort((a, b) => b.submitted_at.localeCompare(a.submitted_at))
        .map((report) => ({
          ...report,
          credibility: reputations.get(report.contributor)?.score ?? 0.5,
          event_id: eventOf.get(report.id)?.id ?? null,
          event_status: (report.withdrawn_at ? "withdrawn" : eventOf.get(report.id)?.status ?? "expired") as
            | EventStatus
            | "withdrawn",
          label: db.labels.find((label) => label.report_id === report.id) ?? null,
        })),
      events,
      official: db.official,
      validations: db.validations,
      metrics: {
        verification: verificationMetrics(db.reports.filter((r) => !r.test), db.labels, events),
        rules: [pilot.dev, pilot.test],
        warmup: [...pilot.reputations].map(([contributor, reputation]) => ({
          contributor,
          nickname: nickname(contributor),
          ...reputation,
        })),
        sensitivity: sensitivityAnalysis(db.reports, db.labels, now),
        propagation: propagationStats(events, db.propagation),
        accuracy: estimateAccuracy(db.validations),
      },
      counts: {
        reports: db.reports.length,
        labels: db.labels.length,
        segments: db.segments.length,
        traces: db.traces.length,
      },
    };
  });
}

/** Name of the stop a scenario needs a route at, when the dataset has none there. */
function needsRouteAt(scenario: Scenario): string | null {
  const stopId = stopMissingRoute(scenario, (id) => routesAt(id).length > 0);
  return stopId && (getStop(stopId)?.name ?? stopId);
}

export async function loadScenario(scenarioId: string, actor: string) {
  if (!replaysAllowed()) throw new HttpError(403, "Replays are off on this deployment. Set KOMYUT_DEMO=on to allow them.");
  const scenario = getScenario(scenarioId);
  if (!scenario) throw new HttpError(404, "Unknown scenario.");
  await ensureDataset();
  const missing = needsRouteAt(scenario);
  if (missing) throw new HttpError(409, `This scenario needs a route that stops at ${missing}. Add one first.`);
  const now = new Date();
  const at = (offset: number) => new Date(now.getTime() + offset * 60_000).toISOString();
  const replay = { scenario_id: scenario.id };
  const reports: Report[] = [];
  const labels: ReportLabel[] = [];
  const official: OfficialObservation[] = [];

  for (const step of scenario.steps) {
    if (step.type === "report") {
      const report: Report = {
        id: newId("r"),
        category: step.category,
        kind: step.kind,
        stop_id: step.stop_id,
        route_id: step.on_route ? routesAt(step.stop_id)[0].id : null,
        details: step.details,
        contributor: pseudonymize(`replay:${scenario.id}:${step.actor}`),
        observed_at: at(step.offset_mins),
        submitted_at: at(step.offset_mins),
        distance_to_stop_m: step.distance_to_stop_m,
        withdrawn_at: null,
        replay,
      };
      reports.push(report);
      labels.push({
        report_id: report.id,
        label: step.truth,
        basis: "controlled_scenario",
        labeled_at: now.toISOString(),
        split: "dev",
        note: `Scripted in scenario “${scenario.title}”.`,
      });
    } else {
      official.push({
        id: newId("o"),
        source: step.source,
        kind: step.kind,
        title: step.title,
        summary: step.summary,
        area: step.area,
        reading: step.reading,
        observed_at: at(step.offset_mins),
        valid_until: at(step.offset_mins + step.validity_mins),
        connection: "manual",
        replay,
      });
    }
  }

  await store.write((db) => {
    db.reports.push(...reports);
    db.labels.push(...labels);
    db.official.push(...official);
    audit(db, actor, "replay.load", scenario.id);
  });
  invalidateSnapshot();
  return { loaded: scenario.id, reports: reports.length, official: official.length };
}

/** Clears existing replays, then loads every scenario the dataset supports. */
export async function loadAllScenarios(actor: string) {
  await clearReplays(actor);
  let totalReports = 0;
  let totalOfficial = 0;
  await ensureDataset();
  const scenarios = SCENARIOS.filter((scenario) => !needsRouteAt(scenario));
  for (const scenario of scenarios) {
    const result = await loadScenario(scenario.id, actor);
    totalReports += result.reports;
    totalOfficial += result.official;
  }
  return { loaded_scenarios: scenarios.length, reports: totalReports, official: totalOfficial };
}

/** Removes all replay data, leaving real contributions untouched. */
export async function clearReplays(actor: string) {
  const result = await store.write((db) => {
    const replayIds = new Set(db.reports.filter((r) => r.replay).map((r) => r.id));
    db.reports = db.reports.filter((r) => !replayIds.has(r.id));
    db.labels = db.labels.filter((label) => !replayIds.has(label.report_id));
    db.official = db.official.filter((o) => !o.replay);
    audit(db, actor, "replay.clear", `${replayIds.size} reports`);
    return { removed_reports: replayIds.size };
  });
  invalidateSnapshot();
  return result;
}

/**
 * Labels a report for the evaluation. Each label belongs to the warm-up, the
 * development set (for tuning parameters), or the test set (used once). A
 * report can't move between sets, so nothing tuned on development evidence
 * leaks into the test results. Labels never change live reputations.
 */
export async function setLabel(body: Record<string, unknown>, actor: string) {
  if (typeof body.report_id !== "string") throw new HttpError(400, "report_id is required.");
  if (!oneOf(body.label, LABELS)) throw new HttpError(400, "label must be true, false, or unknown.");
  if (!oneOf(body.basis, BASES)) throw new HttpError(400, "basis is required.");
  if (body.split !== undefined && !oneOf(body.split, SPLITS)) throw new HttpError(400, "split must be warmup, dev, or test.");
  const reportId = body.report_id;
  const labelValue = body.label;
  const basis = body.basis;
  const requested = body.split as EvalSplit | undefined;
  const now = new Date();
  return store.write((db) => {
    if (!db.reports.some((r) => r.id === reportId)) throw new HttpError(404, "Report not found.");
    const existing = db.labels.find((l) => l.report_id === reportId);
    const split = requested ?? (existing ? splitOf(existing) : "dev");
    if (existing && splitOf(existing) !== split) {
      throw new HttpError(409, `This report is already in the ${splitOf(existing)} set and can't move to ${split}.`);
    }
    const label: ReportLabel = {
      report_id: reportId,
      label: labelValue,
      basis,
      labeled_at: now.toISOString(),
      note: typeof body.note === "string" ? body.note.slice(0, 500) : undefined,
      split,
    };
    db.labels = [...db.labels.filter((l) => l.report_id !== reportId), label];
    audit(db, actor, "label.set", `${reportId}: ${labelValue} (${split})`);
    return label;
  });
}

/**
 * Labels a scripted set of test reports at once from a CSV of
 * `ref,label,split`, matched on the reference each tester entered.
 */
export async function importLabels(body: Record<string, unknown>, actor: string) {
  const lines = (typeof body.csv === "string" ? body.csv : "").split(/\r?\n/).map((line) => line.trim()).filter(Boolean);
  if (lines[0]?.toLowerCase().replace(/\s/g, "") === "ref,label,split") lines.shift();
  const rows = lines.map((line, i) => {
    const [ref = "", label, split] = line.split(",").map((cell) => cell.trim().replace(/^"|"$/g, ""));
    if (!ref || !oneOf(label, ["true", "false"] as const) || !oneOf(split, SPLITS)) {
      throw new HttpError(400, `Line ${i + 1} must be ref,label,split, e.g. T-001,true,test.`);
    }
    return { ref, label, split };
  });
  if (rows.length === 0) throw new HttpError(400, "Add at least one line, e.g. T-001,true,test.");
  if (new Set(rows.map((row) => row.ref)).size !== rows.length) throw new HttpError(400, "Each reference may appear only once.");
  const now = new Date().toISOString();
  return store.write((db) => {
    const missing: string[] = [];
    let labeled = 0;
    for (const { ref, label, split } of rows) {
      const reports = db.reports.filter((r) => r.test?.ref === ref && r.withdrawn_at === null);
      if (reports.length === 0) missing.push(ref);
      for (const report of reports) {
        const existing = db.labels.find((l) => l.report_id === report.id);
        if (existing && splitOf(existing) !== split) {
          throw new HttpError(409, `${ref} is already in the ${splitOf(existing)} set and can't move to ${split}.`);
        }
        db.labels = db.labels.filter((l) => l.report_id !== report.id);
        db.labels.push({ report_id: report.id, label, basis: "controlled_scenario", labeled_at: now, split });
        labeled += 1;
      }
    }
    audit(db, actor, "label.import", `${labeled} labels, ${missing.length} references not found`);
    return { labeled, missing };
  });
}

/** A manually entered official record — always labeled "manual", never "live". */
export async function addOfficial(body: Record<string, unknown>, actor: string) {
  if (!oneOf(body.source, SOURCES)) throw new HttpError(400, "Unknown source.");
  if (!oneOf(body.kind, OFFICIAL_KINDS)) throw new HttpError(400, "Unknown record kind.");
  const stop = typeof body.stop_id === "string" ? getStop(body.stop_id) : undefined;
  if (!stop) throw new HttpError(400, "Pick the stop nearest the record's area.");
  const radius = typeof body.radius_km === "number" ? Math.min(Math.max(body.radius_km, 0.1), 20) : 1;
  const validity = typeof body.validity_mins === "number" ? Math.min(Math.max(body.validity_mins, 5), 24 * 60) : 60;
  const value = Number(body.reading_value);
  const threshold = Number(body.reading_threshold);
  const now = new Date();
  const record: OfficialObservation = {
    id: newId("o"),
    source: body.source,
    kind: body.kind,
    title: typeof body.title === "string" && body.title.trim() ? body.title.trim().slice(0, 120) : "Manual record",
    summary: typeof body.summary === "string" ? body.summary.slice(0, 500) : "",
    area: { label: `${stop.name} area`, lat: stop.lat, lng: stop.lng, radius_km: radius },
    reading:
      body.kind === "sensor_reading" && Number.isFinite(value) && Number.isFinite(threshold)
        ? { metric: "water_level_m", value, threshold }
        : undefined,
    observed_at: now.toISOString(),
    valid_until: new Date(now.getTime() + validity * 60_000).toISOString(),
    connection: "manual",
    replay: null,
  };
  await store.write((db) => {
    db.official.push(record);
    audit(db, actor, "official.add", `${record.source} ${record.kind}: ${record.title}`);
  });
  invalidateSnapshot();
  return record;
}

/**
 * Records a field validation ride and computes both estimates for the same
 * departure on verified routes: the baseline (curated data only) and the
 * enriched plan, using only conditions and travel times known at departure.
 */
export async function addValidation(body: Record<string, unknown>, actor: string) {
  const origin = typeof body.origin_id === "string" ? getStop(body.origin_id) : undefined;
  const destination = typeof body.destination_id === "string" ? getStop(body.destination_id) : undefined;
  if (!origin || !destination) throw new HttpError(400, "Pick both stops.");
  const departValue = typeof body.depart_at === "string" ? body.depart_at : "";
  const departInstant = cebuInstant(departValue);
  if (!departInstant) throw new HttpError(400, "Departure must be YYYY-MM-DDTHH:MM (Cebu time).");
  const observed = Number(body.observed_mins);
  if (!(observed > 0 && observed < 24 * 60)) throw new HttpError(400, "Observed minutes must be positive.");
  const condition = body.condition === "disruption" ? "disruption" : "baseline";
  const routeId = typeof body.route_id === "string" && body.route_id !== "" ? body.route_id : undefined;
  if (routeId && getRoute(routeId)?.provenance.status !== "verified") {
    throw new HttpError(400, "Validation rides must use a verified route.");
  }

  const storage = await store.storageMode();
  const snapshot = await store.read((db) => buildSnapshot(db, departInstant, storage));
  const request = {
    origin: origin.id,
    destination: destination.id,
    preference: "fastest" as const,
    depart: cebuDepartureTime(departInstant),
    verifiedOnly: true,
    routeIds: routeId ? [routeId] : undefined,
  };
  const conditions = compileConditions(effectsAt(snapshot, departInstant));
  const baseline = planJourney(request);
  const enriched = planJourney({ ...request, conditions });
  if (baseline.status !== "ok") throw new HttpError(400, "No verified route connects those stops at that time.");
  const hops = enriched.status === "ok" ? enriched.itinerary.legs.flatMap((leg) => (leg.kind === "ride" ? leg.hops : [])) : [];
  const validation: FieldValidation = {
    id: newId("v"),
    origin_id: origin.id,
    destination_id: destination.id,
    depart_at: departValue,
    condition,
    observed_mins: observed,
    route_id: routeId,
    segments_total: hops.length,
    segments_replaced: hops.filter((hop) => conditions.observed.has(`${hop.route_id}|${hop.from}|${hop.to}`)).length,
    baseline_mins: Math.round(baseline.itinerary.total_mins),
    enriched_mins: enriched.status === "ok" ? Math.round(enriched.itinerary.total_mins) : null,
    recorded_at: new Date().toISOString(),
    note: typeof body.note === "string" ? body.note.slice(0, 500) : undefined,
  };
  await store.write((db) => {
    db.validations.push(validation);
    audit(db, actor, "validation.add", validation.id);
  });
  return validation;
}

export const EXPORT_KINDS = ["rides", "decisions", "propagation", "sensitivity"] as const;
export type ExportKind = (typeof EXPORT_KINDS)[number];

/** CSV exports for analysis outside the app (Objective 4). */
export async function exportCsv(kind: ExportKind): Promise<string> {
  const now = new Date();
  return store.read((db) => {
    if (kind === "rides") {
      return toCsv(
        db.validations.map((v) => ({
          ...v,
          baseline_abs_error: v.baseline_mins === null ? null : Math.abs(v.baseline_mins - v.observed_mins),
          enriched_abs_error: v.enriched_mins === null ? null : Math.abs(v.enriched_mins - v.observed_mins),
        })),
        ["id", "origin_id", "destination_id", "depart_at", "route_id", "condition", "observed_mins", "baseline_mins", "enriched_mins", "baseline_abs_error", "enriched_abs_error", "segments_total", "segments_replaced", "recorded_at", "note"]
      );
    }
    if (kind === "sensitivity") {
      return toCsv(
        sensitivityAnalysis(db.reports, db.labels, now).map((row) => ({ ...row })),
        ["parameter", "value", "chosen", "labeled", "false_admission", "false_rejection"]
      );
    }
    const { events } = evaluateSensing(db, now);
    if (kind === "propagation") {
      return toCsv(
        propagationStats(events, db.propagation).samples.map((sample) => {
          const event = events.find((e) => e.id === sample.event_id)!;
          return { ...sample, category: event.category, stop_id: event.stop_id, route_id: event.route_id };
        }),
        ["event_id", "category", "stop_id", "route_id", "source_at", "published_at", "first_route_response_at", "decision_mins", "minutes", "replay"]
      );
    }
    // Test reports are decided under the held warm-up reputations, as in the evaluation.
    const labelOf = new Map(db.labels.map((label) => [label.report_id, label]));
    const testEvents = labeledTestEvents(db.reports, db.labels, now);
    const all = [...events, ...testEvents.events];
    const byConfidence = confidenceAdmitted(all);
    const live = db.reports.filter((r) => !r.test);
    const byCount = new Set([
      ...countOnlyAdmitted(reportEvidence(live), now),
      ...countOnlyAdmitted(testEvents.evidence, now),
    ]);
    const eventOf = new Map(all.flatMap((event) => event.evidence_ids.map((id) => [id, event] as const)));
    return toCsv(
      db.reports
        .filter((report) => report.kind !== "clearance")
        .map((report) => {
          const label = labelOf.get(report.id);
          return {
            report_id: report.id,
            category: report.category,
            kind: report.kind,
            stop_id: report.stop_id,
            route_id: report.route_id,
            submitted_at: report.submitted_at,
            withdrawn: report.withdrawn_at !== null,
            event_id: eventOf.get(report.id)?.id ?? null,
            split: label ? splitOf(label) : null,
            label: label?.label ?? null,
            basis: label?.basis ?? null,
            test_ref: report.test?.ref ?? null,
            pilot: Boolean(report.test),
            confidence_rule_admitted: byConfidence.has(report.id),
            count_only_admitted: byCount.has(report.id),
            replay: report.replay !== null,
          };
        }),
        ["report_id", "category", "kind", "stop_id", "route_id", "submitted_at", "withdrawn", "event_id", "split", "label", "basis", "pilot", "test_ref", "confidence_rule_admitted", "count_only_admitted", "replay"]
      );
  });
}
