import { BLOCKING_HOLD_MAX_MINS, CATEGORY_POLICY, DEFAULT_PARAMS, type SensingParams } from "@/core/sensing/policy";
import { NEW_CONTRIBUTOR, updateReputation } from "@/core/sensing/reputation";
import type {
  Evidence,
  EventStatus,
  EvidenceWeight,
  Report,
  ReportCategory,
  ReportDetails,
  ReportOutcome,
  Reputation,
  TransitEvent,
} from "@/core/sensing/types";

const MINUTE = 60_000;
const time = (iso: string) => new Date(iso).getTime();
const iso = (ms: number) => new Date(ms).toISOString();

/** Equation 3's product: independent evidence combines without exceeding 1. */
export function combine(weights: readonly number[]): number {
  return 1 - weights.reduce((remaining, weight) => remaining * (1 - weight), 1);
}

/** e^(−Δt/τ); evidence from the future counts for nothing. */
export function decay(ageMins: number, tauMins: number): number {
  return ageMins < 0 ? 0 : Math.exp(-ageMins / tauMins);
}

export type Side = "support" | "clear" | "unresolved";

/**
 * Conflict rule (Section 3.4.4): the side whose summed support leads by at
 * least δ is taken as the current state; otherwise the event stays pending.
 */
export function resolveConflict(support: number, opposition: number, margin: number): Side {
  if (opposition === 0) return "support";
  if (support === 0) return "clear";
  // The small tolerance keeps an exact δ lead from failing on float rounding.
  if (support - opposition >= margin - 1e-9) return "support";
  if (opposition - support >= margin - 1e-9) return "clear";
  return "unresolved";
}

/** Commuter reports as scoring evidence. Withdrawn reports never count. */
export function reportEvidence(reports: readonly Report[]): Evidence[] {
  return reports
    .filter((report) => report.withdrawn_at === null)
    .map((report) => ({
      id: report.id,
      source_key: report.contributor,
      origin: "commuter",
      kind: report.kind,
      category: report.category,
      stop_id: report.stop_id,
      route_id: report.route_id,
      details: report.details,
      observed_at: report.observed_at,
      submitted_at: report.submitted_at,
      replay: report.replay !== null,
    }));
}

/**
 * Reports match by category, location, and (for vehicle-specific categories)
 * service. Routes are stored per direction, so the service carries direction:
 * a delayed vehicle and a normally moving one are never merged.
 */
function matchKey(evidence: Evidence): string {
  const policy = CATEGORY_POLICY[evidence.category];
  return `${evidence.category}|${evidence.stop_id}|${policy.requires_route ? evidence.route_id : "*"}`;
}

/** Groups by match key and time window only; used by the count-only comparison rule. */
export function cluster(evidence: readonly Evidence[]): Evidence[][] {
  const open = new Map<string, { items: Evidence[]; last: number }>();
  const clusters: Evidence[][] = [];
  for (const item of [...evidence].sort((a, b) => time(a.observed_at) - time(b.observed_at))) {
    const key = matchKey(item);
    const observed = time(item.observed_at);
    const current = open.get(key);
    if (current && observed - current.last <= CATEGORY_POLICY[item.category].match_window_mins * MINUTE) {
      current.items.push(item);
      if (item.kind !== "clearance") current.last = observed;
    } else if (item.kind !== "clearance") {
      const next = { items: [item], last: observed };
      open.set(key, next);
      clusters.push(next.items);
    }
  }
  return clusters;
}

/** Evidence with the reputation its contributor had when it arrived. */
interface Weighted {
  evidence: Evidence;
  reputation: number;
}

interface Candidate {
  id: string;
  key: string;
  category: ReportCategory;
  items: Weighted[];
  publishedAt: number | null;
  /** Two or more distinct sources had supported it while published. */
  corroborated: boolean;
  /** Highest confidence at which it disabled its edges; 0 if it never did. */
  peakBlocking: number;
  closeAt: number;
}

interface Score {
  support: Weighted[];
  opposing: Weighted[];
  supportSum: number;
  opposingSum: number;
  confidence: number;
  side: Side;
  details: ReportDetails;
  impassable: boolean;
}

function weightAt({ evidence, reputation }: Weighted, at: number, params: SensingParams): number {
  if (evidence.valid_until && at > time(evidence.valid_until)) return 0;
  const tau = CATEGORY_POLICY[evidence.category].tau_mins * params.tau_scale;
  return reputation * decay((at - time(evidence.observed_at)) / MINUTE, tau);
}

/** Each source counts once per event, with its latest statement; a later "cleared" replaces its own report. */
function latestPerSource(items: readonly Weighted[]): Weighted[] {
  const latest = new Map<string, Weighted>();
  for (const item of items) {
    const existing = latest.get(item.evidence.source_key);
    if (!existing || time(item.evidence.observed_at) >= time(existing.evidence.observed_at)) {
      latest.set(item.evidence.source_key, item);
    }
  }
  return [...latest.values()];
}

function median(values: number[]): number {
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
}

/** Severity agreed by at least half of the supporting weight. */
function aggregateDetails(items: readonly Weighted[], at: number, params: SensingParams): ReportDetails {
  const weights = items.map((item) => weightAt(item, at, params));
  const total = weights.reduce((sum, weight) => sum + weight, 0);
  const share = (matches: (details: ReportDetails) => boolean) =>
    total > 0
      ? items.reduce((sum, item, i) => sum + (matches(item.evidence.details) ? weights[i] : 0), 0) / total
      : 0;
  const details: ReportDetails = {};
  const delays = items.flatMap(({ evidence }) => evidence.details.delay_mins ?? []);
  if (delays.length > 0) details.delay_mins = median(delays);
  if (items.some(({ evidence }) => evidence.details.flood_level)) {
    details.flood_level = share((d) => d.flood_level === "impassable") >= 0.5 ? "impassable" : "passable";
  }
  if (items.some(({ evidence }) => evidence.details.road_status)) {
    details.road_status = share((d) => d.road_status === "closed") >= 0.5 ? "closed" : "slow";
  }
  return details;
}

function score(items: readonly Weighted[], at: number, params: SensingParams): Score {
  const latest = latestPerSource(items);
  const support = latest.filter(({ evidence }) => evidence.kind !== "clearance");
  const opposing = latest.filter(({ evidence }) => evidence.kind === "clearance");
  const supportWeights = support.map((item) => weightAt(item, at, params));
  const opposingWeights = opposing.map((item) => weightAt(item, at, params));
  const sum = (values: number[]) => values.reduce((a, b) => a + b, 0);
  const supportSum = sum(supportWeights);
  const opposingSum = sum(opposingWeights);
  const details = aggregateDetails(support, at, params);
  return {
    support,
    opposing,
    supportSum,
    opposingSum,
    confidence: combine(supportWeights),
    side: support.length === 0 ? "clear" : resolveConflict(supportSum, opposingSum, params.margin),
    details,
    impassable: details.flood_level === "impassable" || details.road_status === "closed",
  };
}

/** First moment after `from` when confidence drops below θ_exp (confidence only falls between reports). */
function fadeTime(items: readonly Weighted[], from: number, params: SensingParams): number {
  if (score(items, from, params).confidence < params.expire) return from;
  let low = from;
  let high = from + 10 * CATEGORY_POLICY[items[0].evidence.category].tau_mins * params.tau_scale * MINUTE;
  while (high - low > 1000) {
    const mid = (low + high) / 2;
    if (score(items, mid, params).confidence < params.expire) high = mid;
    else low = mid;
  }
  return high;
}

const isHeld = (candidate: Candidate) =>
  CATEGORY_POLICY[candidate.category].clearance_required && candidate.peakBlocking > 0;

/** Updates a candidate after new evidence arrives at `at`. */
function advance(candidate: Candidate, at: number, params: SensingParams): Score {
  const s = score(candidate.items, at, params);
  if (s.side === "clear") {
    candidate.closeAt = at;
    return s;
  }
  if (s.side === "support" && s.confidence >= params.publish) candidate.publishedAt ??= at;
  if (candidate.publishedAt !== null && s.side === "support" && s.support.length >= 2) candidate.corroborated = true;
  if (candidate.publishedAt !== null && s.side === "support" && s.impassable && s.confidence >= params.block) {
    candidate.peakBlocking = Math.max(candidate.peakBlocking, s.confidence);
  }
  const lastObserved = Math.max(...candidate.items.map(({ evidence }) => time(evidence.observed_at)));
  candidate.closeAt = isHeld(candidate)
    ? lastObserved + BLOCKING_HOLD_MAX_MINS * MINUTE
    : candidate.publishedAt !== null
      ? fadeTime(candidate.items, at, params)
      : Math.max(at, lastObserved + CATEGORY_POLICY[candidate.category].match_window_mins * MINUTE);
  return s;
}

/**
 * Judges contributors when an event closes. A report is accurate when its side
 * matches the outcome, established by corroboration from distinct sources, a
 * matching official reading, or the conflict rule. An uncorroborated report is
 * not evidence of a false one, so it changes nothing.
 */
function outcomesOf(candidate: Candidate, params: SensingParams): Omit<ReportOutcome, "at">[] {
  const s = score(candidate.items, candidate.closeAt, params);
  const window = CATEGORY_POLICY[candidate.category].conflict_window_mins * MINUTE;
  const contradicted = (item: Weighted, others: readonly Weighted[]) =>
    others.some(
      (other) => Math.abs(time(other.evidence.observed_at) - time(item.evidence.observed_at)) <= window
    );
  const outcomes: Omit<ReportOutcome, "at">[] = [];
  const judge = (item: Weighted, accurate: boolean) => {
    if (item.evidence.origin !== "commuter") return;
    outcomes.push({ event_id: candidate.id, contributor: item.evidence.source_key, accurate });
  };
  const conflict = s.support.length > 0 && s.opposing.length > 0;
  if (s.side === "clear") {
    if (!conflict) return outcomes; // reporters cleared their own event
    for (const item of s.opposing) judge(item, true);
    for (const item of s.support) {
      if (contradicted(item, s.opposing)) judge(item, false);
      else if (candidate.corroborated) judge(item, true); // it was there, then it cleared
    }
  } else if (s.side === "support") {
    if (candidate.corroborated || (conflict && candidate.publishedAt !== null)) {
      for (const item of s.support) judge(item, true);
      for (const item of s.opposing) if (contradicted(item, s.support)) judge(item, false);
    }
  }
  return outcomes;
}

/** A held closure keeps the severity it was confirmed with. */
function heldDetails(category: ReportCategory, details: ReportDetails): ReportDetails {
  return category === "flooding" ? { ...details, flood_level: "impassable" } : { ...details, road_status: "closed" };
}

function describe(candidate: Candidate, now: number, params: SensingParams): TransitEvent {
  const closed = candidate.closeAt <= now;
  const at = closed ? candidate.closeAt : now;
  const s = score(candidate.items, at, params);
  const held = isHeld(candidate) && s.side === "support";
  let status: EventStatus;
  if (closed) status = s.side === "clear" ? "cleared" : "expired";
  else status = candidate.publishedAt !== null && s.side === "support" ? "published" : "pending";

  const evidence = candidate.items.map((item) => item.evidence);
  const observed = evidence.map((item) => time(item.observed_at));
  const official = s.support.filter((item) => item.evidence.origin === "official");
  const weigh = (item: Weighted): EvidenceWeight => ({
    evidence_id: item.evidence.id,
    origin: item.evidence.origin,
    kind: item.evidence.kind,
    age_mins: (at - time(item.evidence.observed_at)) / MINUTE,
    reputation: item.reputation,
    weight: weightAt(item, at, params),
  });
  return {
    id: candidate.id,
    category: candidate.category,
    stop_id: evidence[0].stop_id,
    route_id: CATEGORY_POLICY[candidate.category].requires_route ? evidence[0].route_id : null,
    status,
    confidence: held ? Math.max(candidate.peakBlocking, s.confidence) : s.confidence,
    support: s.supportSum,
    opposition: s.opposingSum,
    contested: !closed && s.side === "unresolved",
    blocking: status === "published" && (held || (s.impassable && s.confidence >= params.block)),
    details: held ? heldDetails(candidate.category, s.details) : s.details,
    independent_sources: s.support.length,
    official_sources: official.length,
    confirmations: s.support.filter((item) => item.evidence.kind === "confirmation").length,
    opposing_sources: s.opposing.length,
    official: official[0]?.evidence.official ?? null,
    first_observed_at: iso(Math.min(...observed)),
    last_observed_at: iso(Math.max(...observed)),
    first_submitted_at: iso(Math.min(...evidence.map((item) => time(item.submitted_at)))),
    published_at: candidate.publishedAt === null ? null : iso(candidate.publishedAt),
    expires_at: closed ? null : iso(candidate.closeAt),
    closed_at: closed ? iso(candidate.closeAt) : null,
    evidence_ids: evidence.map((item) => item.id),
    weights: [...s.support, ...s.opposing].map(weigh),
    replay: evidence.some((item) => item.replay),
  };
}

export interface PipelineOptions {
  params?: SensingParams;
  /** Starting reputations, e.g. after a warm-up phase. */
  initial?: ReadonlyMap<string, Reputation>;
  /** Hold reputations at their starting values (the labeled-report test). */
  freeze?: boolean;
}

export interface PipelineResult {
  events: TransitEvent[];
  reputations: Map<string, Reputation>;
  outcomes: ReportOutcome[];
}

/**
 * The verification procedure of Section 3.4.3, replayed over the evidence log
 * up to `now`. Reports are taken in arrival order; each is weighted by the
 * reputation its contributor had on arrival, and reputations change only when
 * an event closes, in one pass. Deterministic and pure, so the same function
 * serves the live feed, replays, and the evaluation.
 */
export function runPipeline(evidence: readonly Evidence[], now: Date, options: PipelineOptions = {}): PipelineResult {
  const params = options.params ?? DEFAULT_PARAMS;
  const nowMs = now.getTime();
  const reputations = new Map(options.initial ?? []);
  const outcomes: ReportOutcome[] = [];
  const open = new Map<string, Candidate>();
  const all: Candidate[] = [];

  const settle = (until: number) => {
    const closing = [...open.values()].filter((c) => c.closeAt <= until).sort((a, b) => a.closeAt - b.closeAt);
    for (const candidate of closing) {
      open.delete(candidate.key);
      if (options.freeze) continue;
      for (const outcome of outcomesOf(candidate, params)) {
        const current = reputations.get(outcome.contributor) ?? NEW_CONTRIBUTOR;
        reputations.set(outcome.contributor, updateReputation(current, outcome.accurate, params.forgetting));
        outcomes.push({ ...outcome, at: iso(candidate.closeAt) });
      }
    }
  };

  const arrivals = evidence
    .filter((item) => time(item.submitted_at) <= nowMs && time(item.observed_at) <= nowMs)
    .sort((a, b) => time(a.submitted_at) - time(b.submitted_at) || a.id.localeCompare(b.id));

  for (const item of arrivals) {
    const at = time(item.submitted_at);
    // Events that closed before this arrival, including one cleared a moment ago.
    settle(at - 1);
    const key = matchKey(item);
    const reputation =
      item.origin === "official"
        ? params.official_reputation
        : (reputations.get(item.source_key) ?? NEW_CONTRIBUTOR).score;
    let candidate = open.get(key);
    if (candidate && candidate.closeAt <= at && candidate.items.some((i) => i.evidence.kind === "clearance")) {
      settle(at);
      candidate = undefined;
    }
    if (!candidate) {
      // A clearance only speaks to a condition someone has reported.
      if (item.kind === "clearance") continue;
      candidate = {
        id: `ev-${item.id}`,
        key,
        category: item.category,
        items: [],
        publishedAt: null,
        corroborated: false,
        peakBlocking: 0,
        closeAt: Infinity,
      };
      open.set(key, candidate);
      all.push(candidate);
    }
    candidate.items.push({ evidence: item, reputation });
    advance(candidate, at, params);
  }
  settle(nowMs);

  return { events: all.map((candidate) => describe(candidate, nowMs, params)), reputations, outcomes };
}

/** Events only, for callers that don't need reputations. */
export function deriveEvents(evidence: readonly Evidence[], now: Date, options: PipelineOptions = {}): TransitEvent[] {
  return runPipeline(evidence, now, options).events;
}

export const isPublished = (event: TransitEvent) => event.status === "published";
export const isPending = (event: TransitEvent) => event.status === "pending";
