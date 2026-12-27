import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { buildGraph } from "@/core/planner/graph";
import { planOnGraph } from "@/core/planner/search";
import { rideLine } from "@/core/transit/along-line";
import { distanceToLineM, haversineKm } from "@/core/transit/geo";
import { routeCode, routeTitle } from "@/core/transit/naming";
import { normalizeNetwork, normalizeRoute } from "@/core/transit/normalize";
import { headwayAt, headwaySummary } from "@/core/transit/service";
import { myBusGeometry, myBusRoutes, myBusRouteStops } from "@/data/mybus";

/** Fare, stops, departures, first, and last, counted on each poster. */
const POSTER: Record<string, [fare: number, stops: number, trips: number, first: string, last: string]> = {
  "mybus-1-southbound": [45, 13, 28, "07:40", "21:00"], // 13 printed, less Parkmall, plus SM Seaside's second wing
  "mybus-1-northbound": [45, 10, 28, "08:40", "22:00"],
  "mybus-1b-southbound": [45, 5, 24, "09:30", "21:00"],
  "mybus-1b-northbound": [45, 5, 25, "10:00", "22:00"],
  "mybus-2-northbound": [45, 17, 46, "06:00", "21:00"], // 16 printed, plus SM Seaside's second wing
  "mybus-2-southbound": [45, 14, 46, "07:00", "22:00"],
  "mybus-3-northbound": [65, 21, 71, "05:20", "21:00"],
  "mybus-3-southbound": [65, 18, 67, "05:00", "22:00"],
  "mybus-4-to-airport": [65, 8, 31, "06:00", "21:00"],
  "mybus-4-from-airport": [65, 7, 31, "07:00", "22:00"],
  "mybus-free-labangon": [0, 13, 27, "09:00", "23:00"], // 12 printed, plus the start at SM Seaside
};

const at = new Map(myBusRouteStops.map((stop) => [stop.id, stop]));
const route = (id: string) => normalizeRoute(myBusRoutes.find((record) => record.id === id)!);

describe("MyBus", () => {
  it("covers every route on the posters", () => {
    assert.deepEqual(myBusRoutes.map((record) => record.id).sort(), Object.keys(POSTER).sort());
  });

  for (const record of myBusRoutes) {
    it(`matches the poster and the road on ${record.id}`, () => {
      const [fare, stops, trips, first, last] = POSTER[record.id];
      assert.deepEqual(record.fare, { base_fare: fare, flat: true });
      assert.equal(record.stops.length, stops);
      assert.equal(record.departures![0].times.length, trips);
      assert.deepEqual([record.first_trip, record.last_trip], [first, last]);

      const line = myBusGeometry[record.id];
      const ordered = record.stops.map(({ stop_id }) => at.get(stop_id)!);
      for (const stop of ordered) assert.ok(distanceToLineM(stop, line) < 20, `${stop.id} is off the road`);
      // Every hop has its own stretch of road, in travel order.
      ordered.slice(1).forEach((to, i) => {
        const road = rideLine(line, ordered, [ordered[i].id, to.id]);
        assert.ok(road, `no road from ${ordered[i].id} to ${to.id}`);
        const [lng, lat] = road[road.length - 1];
        assert.ok(haversineKm(to, { lat, lng }) < 0.02, `the road to ${to.id} ends elsewhere`);
      });
    });
  }

  it("reads the uneven morning times of Route 3", () => {
    const north = route("mybus-3-northbound");
    assert.equal(headwaySummary(north), "every 5–20 min, 71 trips a day");
    // 07:02 falls between 07:00 and 07:05; 08:45 between 08:40 and 08:50; 13:10 between 13:00 and 13:20.
    assert.deepEqual([422, 525, 790].map((minutes) => headwayAt(north, minutes, 1)), [5, 10, 20]);
    assert.equal(routeCode(route("mybus-1b-northbound")), "R1B");
    assert.equal(routeTitle(route("mybus-1b-northbound")), "SM Seaside – Fuente");
  });

  it("runs the free loop an hour later on weekends", () => {
    const { service } = route("mybus-free-labangon");
    assert.ok(service.kind === "scheduled");
    assert.deepEqual(service.departures.map((set) => [set.days.join(), set.times.at(-1)]), [["weekday", "22:00"], ["saturday,sunday", "23:00"]]);
  });

  it("waits for the printed departure", () => {
    const graph = buildGraph({ ...normalizeNetwork(myBusRouteStops, myBusRoutes, []), transfers: [] });
    const plan = (origin: string, destination: string, minutes: number) =>
      planOnGraph(graph, { origin, destination, preference: "fastest", depart: { dow: 1, minutes } });
    // At 12:05 the next bus from Anjo World is Route 3's 12:20: a 15-minute wait, ₱65.
    const city = plan("mybus-anjo-world", "mybus-sm-city-cebu", 725);
    assert.ok(city.status === "ok" && city.itinerary.fare === 65 && city.itinerary.rides === 1);
    assert.equal(city.itinerary.legs[0].kind === "ride" && city.itinerary.legs[0].wait_mins, 15);
    const free = plan("mybus-sm-seaside", "mybus-tisa-hall", 725);
    assert.ok(free.status === "ok" && free.itinerary.fare === 0);
  });
});
