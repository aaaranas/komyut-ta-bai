import assert from "node:assert/strict";
import { after, before, describe, it } from "node:test";
import { BUNDLED_DATASET, installDataset, routesAt, servedStops } from "@/core/transit/catalog";
import { TEST_DATASET } from "@/core/transit/fixture";
import { searchStops } from "@/core/transit/stop-search";
import { cebuBrtRoutes } from "@/data/cebu-brt";

const find = (query: string) => searchStops(servedStops(), query, () => true).map((stop) => stop.id);

describe("trip search", () => {
  // The Cebu BRT alone, so routes added later don't change these results.
  before(() => installDataset({ ...BUNDLED_DATASET, version: "cbrt-only", routes: cebuBrtRoutes }));
  after(() => installDataset(BUNDLED_DATASET));

  it("offers only stops on a route", () => {
    assert.ok(servedStops().every((stop) => routesAt(stop.id).length > 0));
    assert.deepEqual(find("Parkmall"), []);
  });

  it("matches words in any order, without accents", () => {
    assert.deepEqual(find("fuente osmena"), ["cbrt-fuente"]);
    assert.deepEqual(find("Cebu South Bus Terminal"), ["cbrt-csbt"]);
    assert.deepEqual(find("CSBT"), ["cbrt-csbt"]);
  });

  it("follows the routes of the active dataset, leaving out those outside Metro Cebu", () => {
    installDataset(TEST_DATASET);
    assert.deepEqual(find("parkmall"), ["mybus-parkmall"]);
    assert.deepEqual(find("santa fe"), []);
    assert.deepEqual(find("cbrt"), []);
  });
});
