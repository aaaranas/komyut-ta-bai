import { cebuBrtGeometry, cebuBrtRoutes } from "@/data/cebu-brt";
import { myBusGeometry, myBusRoutes } from "@/data/mybus";
import type { RouteRecord } from "@/data/schema";

/**
 * Routes, added by hand. Each names its stops by id, in travel order, from
 * the stop files in this folder. docs/DATASET.md has a worked example.
 * Check with `npm run validate`.
 */
export const routes: RouteRecord[] = [...cebuBrtRoutes, ...myBusRoutes];

/** Road-following [lng, lat] lines by route id. Optional: without one, the map joins the stops. */
export const routeGeometry: Record<string, [number, number][]> = { ...cebuBrtGeometry, ...myBusGeometry };
