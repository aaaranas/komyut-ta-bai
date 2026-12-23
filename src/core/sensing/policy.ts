import type { ReportCategory } from "@/core/sensing/types";

/**
 * Design inputs for verification and confidence weighting. These are
 * proposed values under evaluation (Objective 4), to be chosen on the
 * development set; change them here and every consumer follows.
 */
export const POLICY_VERSION = "2026-12-23.1";

export interface CategoryPolicy {
  label: string;
  /** τₖ: evidence weight falls as e^(−Δt/τₖ). */
  tau_mins: number;
  /**
   * Reports this far apart (or closer) describe the same event. An event that
   * was never published closes once this long passes without new evidence.
   */
  match_window_mins: number;
  /**
   * Opposite claims observed this close together contradict each other. A
   * clearance long after a report describes a change, not a false report.
   */
  conflict_window_mins: number;
  /** Must the report name the affected service? */
  requires_route: boolean;
  /** Confirmed closures of this category wait for an explicit clearance. */
  clearance_required: boolean;
}

export const CATEGORY_POLICY: Record<ReportCategory, CategoryPolicy> = {
  // Vehicle fullness changes within minutes and stays tied to one service.
  full_vehicle: {
    label: "Full vehicle",
    tau_mins: 15,
    match_window_mins: 20,
    conflict_window_mins: 5,
    requires_route: true,
    clearance_required: false,
  },
  delay: {
    label: "Delay",
    tau_mins: 30,
    match_window_mins: 45,
    conflict_window_mins: 10,
    requires_route: true,
    clearance_required: false,
  },
  flooding: {
    label: "Flooding",
    tau_mins: 90,
    match_window_mins: 180,
    conflict_window_mins: 30,
    requires_route: false,
    clearance_required: true,
  },
  road_disruption: {
    label: "Road disruption",
    tau_mins: 180,
    match_window_mins: 360,
    conflict_window_mins: 30,
    requires_route: false,
    clearance_required: true,
  },
};

/** The tunable parameters of the verification and scoring rules. */
export interface SensingParams {
  /** θ_pub: an event is published when its confidence reaches this. */
  publish: number;
  /** θ_exp: a published event expires below this (θ_exp < θ_pub, so it doesn't flicker). */
  expire: number;
  /** θ_block: an impassable event disables its edges at or above this. */
  block: number;
  /** δ: the lead one side needs before a conflict counts as resolved. */
  margin: number;
  /** λ ∈ (0, 1]: both reputation counts are multiplied by this before each update. */
  forgetting: number;
  /** R_off: fixed reputation of official observations. */
  official_reputation: number;
  /** Multiplies every τₖ; 1 except in the sensitivity analysis. */
  tau_scale: number;
}

/**
 * θ_pub sits just under 0.75, the confidence of two new contributors
 * reporting at the same instant, so that two agreeing reports a few minutes
 * apart still publish while one new contributor alone never does. θ_block sits
 * above R_off and above a reliable contributor's 0.90, so no road is closed on
 * one of those alone. λ = 1 (no forgetting) until the development set supports
 * a lower value.
 */
export const DEFAULT_PARAMS: SensingParams = {
  publish: 0.7,
  expire: 0.3,
  block: 0.92,
  margin: 0.5,
  forgetting: 1,
  official_reputation: 0.9,
  tau_scale: 1,
};

/** Upper bound on how long a confirmed closure holds without any new evidence. */
export const BLOCKING_HOLD_MAX_MINS = 24 * 60;

/**
 * Edge weights under a published event: w(e) = w₀(e) · (1 + αₖ · C), so the
 * effect grows with the evidence and never falls below baseline (Dijkstra
 * stays valid). w(e) = ∞ only when the event marks e impassable and
 * C ≥ θ_block.
 */
export const EFFECT_ALPHA = {
  /** Road and foot edges at a flooded stop: passable water, or impassable but not yet blocking. */
  flooding: { passable: 0.3, impassable: 1 },
  /** Road edges leaving a disrupted stop: slow traffic, or a reported closure not yet blocking. */
  road_disruption: { slow: 1.5, closed: 3 },
} as const;

/**
 * For delays and full vehicles the severity comes from the event itself:
 * αₖ · w₀(e) is the reported delay (or about one headway of extra wait), so
 * the added time is C × that many minutes. A full vehicle never disables a route.
 */
export const ADDITIVE_EFFECT = {
  /** Assumed delay when a report gives no minutes. */
  default_delay_mins: 10,
  full_vehicle_headways: 1,
} as const;

/** Aggregated GPS travel times replace the baseline only with this much support. */
export const TRAVEL_TIME_POLICY = {
  /** Trace collection window and the rides after it. */
  window_days: 60,
  /** k_min */
  min_samples: 3,
  min_contributors: 2,
  max_accuracy_m: 75,
  stop_radius_m: 120,
  max_speed_kmh: 90,
  /** Observed hop time may not exceed this multiple of the baseline. */
  max_baseline_ratio: 4,
  /** Fixes within this distance of where the trip started or ended are dropped on the phone. */
  trim_m: 200,
} as const;

/** A route is flagged for re-checking when enough rides leave its mapped line. */
export const DEVIATION_POLICY = {
  off_route_m: 150,
  min_consecutive_fixes: 3,
  min_duration_s: 60,
  flag_rides: 3,
  flag_contributors: 2,
} as const;

/** Opt-in ride sharing: positions are stop-level and disappear quickly. */
export const RIDE_SHARING_POLICY = { stale_after_mins: 6, min_interval_s: 20 } as const;

/** Pending events ask commuters within this distance. */
export const CONFIRM_RADIUS_M = 500;

/** Submission limits and what puts an account in the review queue. */
export const MODERATION_POLICY = {
  rate_limit: { reports: 10, window_mins: 10 },
  burst: { reports: 5, window_mins: 10 },
} as const;
