import { datasetVersion, getNetwork, scopeOf, stopInScope } from "@/core/transit/catalog";
import { buildGraph, edgesFrom, type TransitGraph } from "@/core/planner/graph";
import { planOnGraph, planOptionsOnGraph, retimeOnGraph, type PlanOption } from "@/core/planner/search";
import type { Itinerary, PlanOutcome, PlanRequest, RetimeOutcome } from "@/core/planner/types";

export { compileConditions, NO_CONDITIONS } from "@/core/planner/conditions";
export type { CompiledConditions, ConditionEffect, EffectTarget } from "@/core/planner/conditions";
export { endOf } from "@/core/planner/search";
export type { PlanOption } from "@/core/planner/search";
export { PREFERENCES } from "@/core/planner/types";
export type * from "@/core/planner/types";

let cached: { version: string; graph: TransitGraph } | null = null;

/** The graph over the active dataset within Metro Cebu, rebuilt when the dataset changes. */
export function getGraph(): TransitGraph {
  const version = datasetVersion();
  if (cached?.version !== version) {
    cached = {
      version,
      graph: buildGraph(getNetwork(), {
        stop: (stop) => stopInScope(stop.id),
        route: (route) => scopeOf(route) !== "out",
      }),
    };
  }
  return cached.graph;
}

/** Fastest, fewest-transfer, and lowest-fare trips for one request. */
export function planOptions(request: Omit<PlanRequest, "preference">, graph = getGraph()): PlanOption[] {
  return planOptionsOnGraph(graph, request);
}

export function planJourney(request: PlanRequest, graph = getGraph()): PlanOutcome {
  return planOnGraph(graph, request);
}

export function retimeItinerary(
  itinerary: Itinerary,
  request: PlanRequest,
  graph = getGraph()
): RetimeOutcome {
  return retimeOnGraph(graph, itinerary, request);
}

/** Baseline in-vehicle minutes for one hop of a route, if the hop exists. */
export function hopMinutes(routeId: string, from: string, to: string, graph = getGraph()): number | undefined {
  const edge = edgesFrom(graph, from).find(
    (candidate) => candidate.kind === "ride" && candidate.route_id === routeId && candidate.to === to
  );
  return edge?.minutes;
}
