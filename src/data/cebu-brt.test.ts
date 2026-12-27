import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { buildGraph } from "@/core/planner/graph";
import { planOnGraph } from "@/core/planner/search";
import { normalizeNetwork } from "@/core/transit/normalize";
import { cebuBrtRoutes, cebuBrtStops } from "@/data/cebu-brt";

/** The regular fares as printed: row n is boarding at stop n, one column per later stop. */
const PRINTED: Record<string, string> = {
  "cbrt-southbound": `
  15 15 15 15 15 15 15.66 17.78 20.43 21.49 23.61 25.47 27.19 29.18 30.90 34.61 35.94 38.85
  15 15 15 15 15 15 15 16.99 18.05 20.17 22.02 23.75 25.73 27.46 31.17 32.49 35.41
  15 15 15 15 15 15 15 15.80 17.92 19.77 21.49 23.48 25.20 28.91 30.24 33.15
  15 15 15 15 15 15 15 16.19 18.05 19.77 21.76 23.48 27.19 28.52 31.43
  15 15 15 15 15 15 15.27 17.12 18.84 20.83 22.55 26.26 27.59 30.50
  15 15 15 15 15 15 15.80 17.52 19.51 21.23 24.94 26.26 29.18
  15 15 15 15 15 15 15.40 17.39 19.11 22.82 24.14 27.06
  15 15 15 15 15 15 15.27 16.99 20.70 22.02 24.94
  15 15 15 15 15 15 15 18.58 19.90 22.82
  15 15 15 15 15 15 15.93 17.25 20.17
  15 15 15 15 15 15 16.19 19.11
  15 15 15 15 15 15 16.99
  15 15 15 15 15 15.13
  15 15 15 15 15
  15 15 15 15
  15 15 15
  15 15
  15`,
  "cbrt-northbound": `
  15 15 15.80 17.52 19.64 21.89 23.61 24.67 27.19 29.18 31.30 32.89 34.21 35.54 37.39 40.04 43.22
  15 15 16.06 18.18 20.43 22.16 23.22 25.73 27.72 29.84 31.43 32.76 34.08 35.94 38.59 41.77
  15 15 15 15 15 15 15.66 17.65 19.77 21.36 22.69 24.01 25.87 28.52 31.70
  15 15 15 15 15 15 15.13 17.25 18.84 20.17 21.49 23.35 26.00 29.18
  15 15 15 15 15 15 15.53 17.12 18.45 19.77 21.63 24.28 27.46
  15 15 15 15 15 15 15 16.33 17.65 19.51 22.16 25.34
  15 15 15 15 15 15 15 15.40 17.25 19.90 23.08
  15 15 15 15 15 15 15 15.53 18.18 21.36
  15 15 15 15 15 15 15 17.12 20.30
  15 15 15 15 15 15 15 17.78
  15 15 15 15 15 15 15.80
  15 15 15 15 15 15
  15 15 15 15 15
  15 15 15 15
  15 15 15
  15 15
  15`,
};

describe("Cebu BRT", () => {
  // Without walking links, or a rider would get off at El Pardo and walk across to Il Corso.
  const graph = buildGraph({ ...normalizeNetwork(cebuBrtStops, cebuBrtRoutes, []), transfers: [] });

  for (const { id, stops } of cebuBrtRoutes) {
    it(`charges every printed fare on ${id}`, () => {
      const rows = PRINTED[id].trim().split("\n").map((row) => row.trim().split(" ").map(Number));
      assert.equal(rows.length, stops.length - 1);
      rows.forEach((row, from) => {
        assert.equal(row.length, stops.length - 1 - from);
        row.forEach((printed, i) => {
          const trip = { origin: stops[from].stop_id, destination: stops[from + 1 + i].stop_id };
          const outcome = planOnGraph(graph, { ...trip, routeIds: [id], preference: "fastest", depart: { dow: 1, minutes: 480 } });
          assert.equal(outcome.status, "ok");
          if (outcome.status === "ok") assert.equal(outcome.itinerary.fare, printed, `${trip.origin} to ${trip.destination}`);
        });
      });
    });
  }

  it("takes 20% off for students, seniors, and PWDs", () => {
    const outcome = planOnGraph(graph, { origin: "cbrt-it-park", destination: "cbrt-il-corso", preference: "fastest", depart: { dow: 1, minutes: 480 } });
    // ₱38.85 × 0.8 = ₱31.08
    assert.ok(outcome.status === "ok" && outcome.itinerary.discounted_fare === 31.08);
  });
});
