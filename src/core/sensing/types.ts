import type { HazardSourceId, OfficialConnection } from "@/core/hazards/types";

/** The four commuter report categories (Section 1.6 delimitation). */
export type ReportCategory = "delay" | "flooding" | "full_vehicle" | "road_disruption";

export const REPORT_CATEGORIES: readonly ReportCategory[] = [
  "delay",
  "flooding",
  "full_vehicle",
  "road_disruption",
];

/**
 * A direct observation, a "Yes" to a confirmation prompt, or a "No" / cleared
 * statement. Observations and confirmations support an event; clearances
 * oppose it. All are weighted by the contributor's reputation and age only.
 */
export type ReportKind = "observation" | "confirmation" | "clearance";

export type FloodLevel = "passable" | "impassable";
export type RoadStatus = "slow" | "closed";

export interface ReportDetails {
  delay_mins?: number;
  flood_level?: FloodLevel;
  road_status?: RoadStatus;
}

/** Ground-truth label used for reputation and for evaluating verification. */
export type TruthLabel = "true" | "false" | "unknown";
export type LabelBasis = "field_observation" | "official_record" | "controlled_scenario";

export interface ReplayTag {
  scenario_id: string;
}

/** A stored commuter report. `contributor` is a salted pseudonym, never a device id. */
export interface Report {
  id: string;
  category: ReportCategory;
  kind: ReportKind;
  stop_id: string;
  /** Affected service; required for delay and full-vehicle reports. */
  route_id: string | null;
  details: ReportDetails;
  contributor: string;
  observed_at: string;
  submitted_at: string;
  /**
   * Distance from the reporter to the stop when location was shared. Raw
   * coordinates are reduced to this on arrival and never stored.
   */
  distance_to_stop_m: number | null;
  withdrawn_at: string | null;
  replay: ReplayTag | null;
  /** Scripted report from a closed-pilot tester: evaluated apart, never public. */
  test?: { ref: string | null } | null;
}

/**
 * "warmup" outcomes set tester reputations before the labeled-report test;
 * "dev" labels tune parameters; the "test" set is used once. Warm-up reports
 * belong to neither evaluation set.
 */
export type EvalSplit = "warmup" | "dev" | "test";

export interface ReportLabel {
  report_id: string;
  label: TruthLabel;
  basis: LabelBasis;
  labeled_at: string;
  note?: string;
  /** Missing on labels made before the split existed; read as "dev". */
  split?: EvalSplit;
}

/** Report or official reading, normalized for scoring. */
export interface Evidence {
  id: string;
  /** Independence unit: one pseudonym, or one official station/advisory. */
  source_key: string;
  origin: "commuter" | "official";
  kind: ReportKind;
  category: ReportCategory;
  stop_id: string;
  route_id: string | null;
  details: ReportDetails;
  observed_at: string;
  submitted_at: string;
  /** Official readings stop counting after their validity period. */
  valid_until?: string;
  official?: { source: HazardSourceId; connection: OfficialConnection };
  replay: boolean;
}

/**
 * pending: held, waiting for evidence (or for a conflict to resolve).
 * published: C reached θ_pub; it changes routes until it expires or clears.
 */
export type EventStatus = "pending" | "published" | "cleared" | "expired";

export interface EvidenceWeight {
  evidence_id: string;
  origin: Evidence["origin"];
  kind: ReportKind;
  age_mins: number;
  /** Reputation when the report arrived. */
  reputation: number;
  /** R · e^(−Δt/τ) */
  weight: number;
}

/** A candidate event: matched evidence about one condition at one place and service. */
export interface TransitEvent {
  id: string;
  category: ReportCategory;
  stop_id: string;
  route_id: string | null;
  status: EventStatus;
  /** C = 1 − Π(1 − Rᵢ e^(−Δtᵢ/τ)) over the supporting side. */
  confidence: number;
  /** S for each side of a possible conflict: Σ Rᵢ e^(−Δtᵢ/τ). */
  support: number;
  opposition: number;
  /** Opposite claims with neither side leading by δ. */
  contested: boolean;
  blocking: boolean;
  details: ReportDetails;
  independent_sources: number;
  official_sources: number;
  confirmations: number;
  opposing_sources: number;
  official: { source: HazardSourceId; connection: OfficialConnection } | null;
  first_observed_at: string;
  last_observed_at: string;
  first_submitted_at: string;
  /** When confidence first reached θ_pub. */
  published_at: string | null;
  /** When the event would stop affecting routes with no new evidence. */
  expires_at: string | null;
  closed_at: string | null;
  evidence_ids: string[];
  weights: EvidenceWeight[];
  replay: boolean;
}

export interface Reputation {
  score: number;
  positive: number;
  negative: number;
}

/** How a closed event judged one contributor's report. */
export interface ReportOutcome {
  event_id: string;
  contributor: string;
  accurate: boolean;
  at: string;
}

export interface SegmentObservation {
  id: string;
  route_id: string;
  from_stop_id: string;
  to_stop_id: string;
  minutes: number;
  observed_at: string;
  contributor: string;
  trace_id: string;
  replay: ReplayTag | null;
}

/** Day type and part of day that travel times are grouped by. */
export type TimeBin = `${"weekday" | "weekend"}-${"early" | "am_peak" | "midday" | "pm_peak" | "evening"}`;

export interface TravelTimeAggregate {
  route_id: string;
  from_stop_id: string;
  to_stop_id: string;
  bin: TimeBin;
  median_mins: number;
  samples: number;
  contributors: number;
  latest_at: string;
}

/** A ride whose trace left the mapped line; raw points stay on the phone. */
export interface RouteDeviation {
  id: string;
  route_id: string;
  near_stop_id: string;
  max_distance_m: number;
  contributor: string;
  observed_at: string;
}

/** A user's flag that a published or pending event is false or harmful. */
export interface MisuseFlag {
  id: string;
  event_id: string;
  report_ids: string[];
  reason: "false" | "harmful";
  flagged_by: string;
  created_at: string;
  reviewed_at: string | null;
}
