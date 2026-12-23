import { BUNDLED_DATASET, type DatasetPayload } from "@/core/transit/catalog";
import type { RouteRecord } from "@/data/schema";

/**
 * Invented routes over the bundled stops, for tests only. The app never
 * loads this file; real routes go in src/data/routes.ts.
 */
const route = (id: string, mode: RouteRecord["mode"], stops: string[], extra: Partial<RouteRecord> = {}): RouteRecord => ({
  id,
  name: `Test route ${id}`,
  mode,
  operator: "Test",
  stops: stops.map((stop_id, i) => ({ stop_id, sequence: i + 1 })),
  fare: { base_fare: 40, flat: true },
  duration_mins: 45,
  frequency_mins: 10,
  // Around the clock, so browser tests pass at any hour.
  first_trip: "00:00",
  last_trip: "23:59",
  verified_date: "2026-01-01",
  direction: "both_ways",
  ...extra,
});

export const TEST_ROUTES: RouteRecord[] = [
  route("test-direct", "mybus", ["mybus-parkmall", "mybus-sm-city-cebu", "csbt", "mybus-talisay-city-hall"]),
  route("test-cheap", "jeepney", ["mybus-sm-city-cebu", "jeep-it-park", "jeep-robinsons-fuente", "mybus-talisay-city-hall"], {
    fare: { base_fare: 15, flat: true },
    duration_mins: 90,
  }),
  route("test-south", "bus", ["argao-terminal", "sibonga", "carcar-rotunda", "naga", "minglanilla", "csbt"], { duration_mins: 120 }),
  route("test-ferry", "ferry", ["hagnaya-port", "santafe-port"], { duration_mins: 60 }),
];

export const TEST_DATASET: DatasetPayload = {
  ...BUNDLED_DATASET,
  version: "test",
  routes: TEST_ROUTES,
  geometry: {},
};
