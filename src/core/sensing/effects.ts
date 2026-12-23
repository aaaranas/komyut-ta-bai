import type { ConditionEffect, EffectTarget } from "@/core/planner/conditions";
import { ADDITIVE_EFFECT, EFFECT_ALPHA } from "@/core/sensing/policy";
import { isSupported } from "@/core/sensing/traces";
import type { TimeBin, TransitEvent, TravelTimeAggregate } from "@/core/sensing/types";
import { ROAD_MODES, type Route } from "@/core/transit/types";

const ROAD_AND_FOOT: EffectTarget[] = [...ROAD_MODES, "walk"];

export interface EffectContext {
  getRoute: (routeId: string) => Route | undefined;
  /** Current headway of a route in minutes. */
  headwayOf: (route: Route) => number;
}

type EffectInput = Pick<
  TransitEvent,
  "id" | "stop_id" | "route_id" | "category" | "status" | "confidence" | "details" | "blocking"
>;

/**
 * Equation 4: translates a published event into one graph operation scaled by
 * its confidence C. Area conditions multiply, w = w₀ · (1 + αₖ · C). Delays and
 * full vehicles take their severity from the event (αₖ · w₀ = the reported
 * minutes, or a headway), which adds C × those minutes. Only blocking events
 * disable edges, and a full vehicle never disables a route.
 */
export function eventEffect(event: EffectInput, context: EffectContext): ConditionEffect | null {
  if (event.status !== "published") return null;
  const c = Math.min(1, Math.max(0, event.confidence));
  const base = { event_id: event.id, stop_id: event.stop_id };

  switch (event.category) {
    case "delay": {
      const route = event.route_id ? context.getRoute(event.route_id) : undefined;
      if (!route) return null;
      const reported = event.details.delay_mins ?? ADDITIVE_EFFECT.default_delay_mins;
      return {
        ...base,
        kind: "slowdown",
        route_id: route.id,
        targets: [route.mode],
        scope: "departing",
        factor: 1,
        added_mins: reported * c,
      };
    }
    case "full_vehicle": {
      const route = event.route_id ? context.getRoute(event.route_id) : undefined;
      if (!route) return null;
      return {
        ...base,
        kind: "boarding_wait",
        route_id: route.id,
        added_mins: context.headwayOf(route) * ADDITIVE_EFFECT.full_vehicle_headways * c,
      };
    }
    case "flooding": {
      if (event.blocking) return { ...base, kind: "closure", targets: ROAD_AND_FOOT };
      const alpha = EFFECT_ALPHA.flooding[event.details.flood_level ?? "passable"];
      return {
        ...base,
        kind: "slowdown",
        route_id: null,
        targets: ROAD_AND_FOOT,
        scope: "incident",
        factor: 1 + alpha * c,
        added_mins: 0,
      };
    }
    case "road_disruption": {
      if (event.blocking) return { ...base, kind: "closure", targets: [...ROAD_MODES] };
      const alpha = EFFECT_ALPHA.road_disruption[event.details.road_status ?? "slow"];
      return {
        ...base,
        kind: "slowdown",
        route_id: null,
        targets: [...ROAD_MODES],
        scope: "departing",
        factor: 1 + alpha * c,
        added_mins: 0,
      };
    }
  }
}

/** Aggregated travel times for one time bin replace the baseline hop times where well supported. */
export function travelTimeEffects(aggregates: readonly TravelTimeAggregate[], bin: TimeBin): ConditionEffect[] {
  return aggregates
    .filter((aggregate) => aggregate.bin === bin && isSupported(aggregate))
    .map((aggregate) => ({
      kind: "observed_time",
      route_id: aggregate.route_id,
      from_stop_id: aggregate.from_stop_id,
      to_stop_id: aggregate.to_stop_id,
      minutes: aggregate.median_mins,
      samples: aggregate.samples,
    }));
}

/** Plain-language consequence of an effect, for alerts. */
export function describeEffect(effect: ConditionEffect | null, routeName?: string): string {
  if (!effect) return "Doesn't change routes yet.";
  switch (effect.kind) {
    case "closure":
      return effect.targets.includes("walk")
        ? "Treated as impassable: trips are routed around this stop, on foot too."
        : "Treated as closed to vehicles: trips are routed around this stop.";
    case "slowdown":
      if (effect.factor > 1) {
        return `Travel ${effect.scope === "departing" ? "leaving" : "near"} this stop estimated ${Math.round((effect.factor - 1) * 100)}% slower.`;
      }
      return `Adds about ${Math.round(effect.added_mins)} min${routeName ? ` to ${routeName}` : ""} from this stop.`;
    case "boarding_wait":
      return `Expect to wait about ${Math.round(effect.added_mins)} min more to board${routeName ? ` ${routeName}` : ""} here.`;
    case "forecast":
      return `Forecast rain: travel near here estimated ${Math.round((effect.factor - 1) * 100)}% slower.`;
    case "observed_time":
      return `Uses an observed travel time of ${Math.round(effect.minutes)} min (${effect.samples} rides).`;
  }
}
