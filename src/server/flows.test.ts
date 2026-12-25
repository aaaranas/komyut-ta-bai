import assert from "node:assert/strict";
import { rm } from "node:fs/promises";
import { after, before, describe, it } from "node:test";
import { TEST_DATA_DIR } from "@/server/test-env"; // first: the store reads its settings on import
import { CONSENT_VERSION } from "@/core/sensing/consent";
import { BUNDLED_DATASET, activeDataset, datasetVersion, getRoute, installDataset } from "@/core/transit/catalog";
import { TEST_DATASET, TEST_ROUTES } from "@/core/transit/fixture";
import { EMPTY_DRAFT, type RouteDraft } from "@/core/transit/route-draft";
import { toGeoJson } from "@/core/transit/geojson";
import * as dataset from "@/server/dataset";
import { HttpError } from "@/server/http";
import * as interest from "@/server/interest";
import * as lab from "@/server/lab";
import * as moderation from "@/server/moderation";
import { roadLine } from "@/server/road-router";
import { deleteRoute, routeMakerData, saveRoute } from "@/server/route-maker";
import * as reports from "@/server/reports";
import * as sensing from "@/server/sensing";
import { emptyDatabase, store } from "@/server/store";
import * as traces from "@/server/traces";

// The app ships without routes, so these flows run on invented ones.
BUNDLED_DATASET.routes.push(...TEST_ROUTES);
installDataset(TEST_DATASET);
installDataset(BUNDLED_DATASET);

const consent = (...on: string[]) => ({
  version: CONSENT_VERSION,
  accepted_at: new Date().toISOString(),
  adult: true,
  choices: Object.fromEntries(on.map((key) => [key, true])),
});
const STOP = "mybus-talisay-city-hall";
const flood = (extra: Record<string, unknown> = {}) => ({
  category: "flooding",
  stop_id: STOP,
  details: { flood_level: "impassable" },
  consent: consent("reporting"),
  ...extra,
});
const refused = (status: number) => (error: unknown) => error instanceof HttpError && error.status === status;

before(() => store.write((db) => void Object.assign(db, emptyDatabase())));
after(() => rm(TEST_DATA_DIR, { recursive: true, force: true }));

describe("reporting", () => {
  it("needs the reporting switch, a valid place, and a past time", async () => {
    await assert.rejects(reports.submitReport(flood({ consent: undefined }), "p-1"), refused(403));
    await assert.rejects(reports.submitReport(flood({ consent: consent("travel_times") }), "p-1"), refused(403));
    await assert.rejects(reports.submitReport(flood({ stop_id: "argao-terminal" }), "p-1"), refused(400));
    await assert.rejects(reports.submitReport(flood({ observed_minutes_ago: -5 }), "p-1"), refused(400));
    await assert.rejects(reports.submitReport(flood({ location: { lat: 14.6, lng: 121, accuracy_m: 10 } }), "p-1"), refused(400));
    assert.equal(await store.read((db) => db.reports.length), 0);
  });

  it("holds the first report, publishes on the second, and never exposes who reported", async () => {
    assert.equal((await reports.submitReport(flood(), "p-1")).event_status, "pending");
    let snapshot = await sensing.currentSnapshot();
    assert.equal(snapshot.pending.length, 1);
    assert.equal(snapshot.events.length, 0);
    assert.equal((await reports.submitReport(flood({ kind: "confirmation" }), "p-2")).event_status, "published");
    snapshot = await sensing.currentSnapshot();
    assert.equal(snapshot.events[0].effect?.kind, "slowdown");
    const body = JSON.stringify(snapshot);
    assert.ok(!body.includes("p-1") && !body.includes("evidence_ids") && !body.includes("weights"));
  });

  it("records the consent version with a server time", async () => {
    const record = await store.read((db) => db.consents.find((c) => c.contributor === "p-1"));
    assert.equal(record?.version, CONSENT_VERSION);
    assert.equal(record?.choices.reporting, true);
  });

  it("limits how fast one account can report", async () => {
    for (let i = 0; i < 10; i++) await reports.submitReport(flood({ stop_id: "csbt" }), "p-fast");
    await assert.rejects(reports.submitReport(flood({ stop_id: "csbt" }), "p-fast"), refused(429));
  });
});

describe("review", () => {
  it("queues bursts and flags, and a suspension stops contributions without touching the event", async () => {
    const event = (await sensing.currentSnapshot()).events[0];
    await reports.flagEvent(event.id, { reason: "false" }, "p-3");
    const { queue } = await moderation.moderationOverview();
    assert.deepEqual(new Set(queue.map((item) => item.contributor)), new Set(["p-1", "p-2", "p-fast"]));
    await moderation.moderate({ contributor: "p-fast", action: "suspend" }, "tester");
    await assert.rejects(reports.submitReport(flood(), "p-fast"), refused(403));
    assert.ok((await sensing.currentSnapshot()).events.some((e) => e.id === event.id));
    const { audit } = await moderation.moderationOverview();
    assert.equal(audit[0].action, "account.suspend");
  });

  it("deleting an account removes its data but does not lift a suspension", async () => {
    const exported = await reports.exportContributor("p-fast");
    assert.equal(exported.reports.length, 10);
    await reports.eraseContributor("p-fast");
    assert.equal((await reports.exportContributor("p-fast")).reports.length, 0);
    await assert.rejects(reports.submitReport(flood(), "p-fast"), refused(403));
  });
});

describe("rides", () => {
  const route = getRoute("test-direct")!;
  it("shares a stop, not coordinates, and removes it on stop", async () => {
    await assert.rejects(traces.shareRide({ route_id: route.id, stop_id: route.stop_ids[0], consent: consent() }, "p-4"), refused(403));
    await traces.shareRide({ route_id: route.id, stop_id: route.stop_ids[0], consent: consent("ride_sharing") }, "p-4");
    const [ride] = (await sensing.currentSnapshot()).shared_rides;
    assert.deepEqual(Object.keys(ride).sort(), ["id", "route_id", "stop_id", "updated_at"]);
    await traces.stopSharing("p-4");
    assert.equal((await sensing.currentSnapshot()).shared_rides.length, 0);
  });

  it("re-checks segments and keeps a deviation", async () => {
    const [a, b, c] = route.stop_ids;
    const segment = (from_stop_id: string, to_stop_id: string, minutes: number) => ({ from_stop_id, to_stop_id, minutes, observed_at: new Date().toISOString() });
    const result = await traces.submitTrace(
      { route_id: route.id, segments: [segment(a, b, 4), segment(a, c, 4), segment(b, c, 0.01)], deviation: { near_stop_id: b, max_distance_m: 300 }, consent: consent("travel_times") },
      "p-4"
    );
    assert.equal(result.accepted, 1);
    assert.equal(result.rejected.length, 2);
    assert.equal(await store.read((db) => db.deviations.length), 1);
  });
});

describe("closed pilot", () => {
  it("keeps testers' reports out of the public app and labels them by reference", async () => {
    await reports.submitReport(flood({ stop_id: "csbt" }), "p-t");
    await moderation.moderate({ contributor: "p-t", action: "tester_reliable" }, "tester");
    const before = (await sensing.currentSnapshot()).pending.length;
    await reports.submitReport(flood({ stop_id: "naga", test_ref: "T-001" }), "p-t");
    assert.equal((await sensing.currentSnapshot()).pending.length, before);
    assert.deepEqual(await lab.importLabels({ csv: "ref,label,split\nT-001,true,test\nT-999,false,test" }, "tester"), { labeled: 1, missing: ["T-999"] });
    await assert.rejects(lab.importLabels({ csv: "T-001,true,dev" }, "tester"), refused(409));
    const overview = await lab.labOverview();
    assert.equal(overview.metrics.rules[1].confidence.labeled, 1);
    assert.match(await lab.exportCsv("decisions"), /T-001/);
  });
});

describe("dataset snapshots", () => {
  const file = (name: string, value: unknown) => ({ name, text: JSON.stringify(value) });

  it("refuses broken layers and stores nothing", async () => {
    const { stops, routes } = toGeoJson(activeDataset());
    const wrongCrs = { ...stops, crs: { properties: { name: "urn:ogc:def:crs:EPSG::32651" } } };
    const crs = await dataset.uploadDataset({ stops: file("s", wrongCrs), routes: file("r", routes), mode: "replace" }, "tester");
    assert.ok(!crs.stored && crs.report.errors.some((e) => e.code === "wrong_crs"));
    const doubled = { ...stops, features: [...stops.features, stops.features[0]] };
    const duplicate = await dataset.uploadDataset({ stops: file("s", doubled), mode: "merge" }, "tester");
    assert.ok(!duplicate.stored && duplicate.report.errors.some((e) => e.code === "duplicate_id"));
    const missing = structuredClone(routes);
    missing.features = [{ ...missing.features[0], properties: { ...missing.features[0].properties, stop_ids: "csbt;nowhere" } }];
    const broken = await dataset.uploadDataset({ routes: file("r", missing), mode: "merge" }, "tester");
    assert.ok(!broken.stored && broken.report.errors.some((e) => e.code === "missing_stop"));
    assert.equal((await dataset.listDatasets()).snapshots.length, 0);
  });

  it("stores, activates, freezes, and plans with a snapshot", async () => {
    const { routes } = toGeoJson(activeDataset());
    const feature = structuredClone(routes.features.find((f) => f.properties.route_id === "test-direct")!);
    feature.properties.name = "Renamed";
    const result = await dataset.uploadDataset({ routes: file("r", { ...routes, features: [feature] }), mode: "merge" }, "tester");
    assert.ok(result.stored);
    assert.equal(datasetVersion(), "bundled", "an upload changes nothing until it is activated");
    const { id } = result.snapshot;
    await dataset.changeDataset({ id, action: "activate" }, "tester");
    assert.equal(datasetVersion(), id);
    assert.equal(getRoute("test-direct")?.name, "Renamed");
    await dataset.changeDataset({ id, action: "freeze" }, "tester");
    await assert.rejects(dataset.changeDataset({ id: "bundled", action: "activate" }, "tester"), refused(409));
    await dataset.changeDataset({ id, action: "unfreeze" }, "tester");
    await dataset.changeDataset({ id: "bundled", action: "activate" }, "tester");
    await dataset.changeDataset({ id, action: "delete" }, "tester");
    assert.equal(await store.getDocument("dataset", id), null);
  });
});

describe("route maker", () => {
  const point = (name: string, lat: number) => ({ kind: "stop" as const, id: null, name, municipality: "Cebu City", type: "street_stop" as const, lat, lng: 123.9 });
  const draft: RouteDraft = {
    ...EMPTY_DRAFT, code: "00X", base_fare: 13, base_km: 4, per_km: 1.8, duration_mins: 20, headway_mins: 8, first_trip: "05:00", last_trip: "21:00",
    points: [point("North", 10.33), point("South", 10.3)],
  };
  const line = [[123.9, 10.33], [123.901, 10.31], [123.9, 10.3]];

  it("saves a route, uses it at once, and deletes it again", async () => {
    const { route_id, warnings } = await saveRoute({ draft, line }, "tester");
    assert.equal(getRoute(route_id)?.code, "00X");
    assert.deepEqual(activeDataset().geometry[route_id], line);
    assert.ok(getRoute("test-direct"), "the other routes stay");
    assert.ok(warnings.some((message) => message.includes("not verified")));
    await deleteRoute(route_id, "tester");
    assert.equal(getRoute(route_id), undefined);
    assert.ok(getRoute("test-direct"));
    await assert.rejects(deleteRoute(route_id, "tester"), refused(404));
  });

  it("refuses unfinished routes and a frozen dataset", async () => {
    await assert.rejects(saveRoute({ draft: { ...draft, base_fare: null }, line }, "tester"), refused(400));
    await assert.rejects(saveRoute({ draft, line: [[0, 0], [1, 1]] }, "tester"), refused(400));
    await assert.rejects(saveRoute({ draft: { ...draft, id: "gone" }, line }, "tester"), refused(404));
    const id = datasetVersion();
    await dataset.changeDataset({ id, action: "freeze" }, "tester");
    assert.equal((await routeMakerData()).frozen, true);
    await assert.rejects(saveRoute({ draft, line }, "tester"), refused(409));
    await assert.rejects(deleteRoute("test-direct", "tester"), refused(409));
    assert.equal(datasetVersion(), id);
    await dataset.changeDataset({ id, action: "unfreeze" }, "tester");
    await dataset.changeDataset({ id: "bundled", action: "activate" }, "tester");
  });

  it("explains road service failures", async () => {
    const reply = (status: number, body: unknown) => (async () => Response.json(body, { status })) as unknown as typeof fetch;
    const points = [{ lat: 10.3, lng: 123.9 }, { lat: 10.33, lng: 123.9 }];
    await assert.rejects(roadLine(points, reply(400, { code: "NoRoute" })), refused(422));
    await assert.rejects(roadLine(points, reply(429, {})), refused(502));
    await assert.rejects(roadLine(points, reply(200, { hello: 1 })), refused(502));
    await assert.rejects(roadLine(points.slice(1), reply(200, {})), refused(400));
  });
});

describe("replay scenarios", () => {
  before(() => store.write((db) => void Object.assign(db, emptyDatabase())));
  it("end the way their descriptions say", async () => {
    await lab.loadAllScenarios("tester");
    const { events } = await lab.labOverview();
    const at = (stop: string, category: string) => events.find((e) => e.stop_id === stop && e.category === category);
    const talisay = at("mybus-talisay-city-hall", "flooding");
    assert.deepEqual([talisay?.status, talisay?.blocking], ["published", true]);
    assert.equal(at("mybus-sm-city-cebu", "flooding")?.status, "pending");
    assert.equal(at("mybus-sm-city-cebu", "delay")?.status, "published");
    const full = at("mybus-parkmall", "full_vehicle");
    assert.deepEqual([full?.status, full?.blocking], ["published", false]);
    const naga = at("naga", "road_disruption");
    assert.deepEqual([naga?.status, naga?.contested], ["pending", true]);
  });
});

describe("a dataset without routes", () => {
  it("skips the scenarios that need one and says why", async () => {
    const routes = BUNDLED_DATASET.routes.splice(0);
    installDataset(TEST_DATASET);
    installDataset(BUNDLED_DATASET);
    try {
      assert.equal((await lab.loadAllScenarios("tester")).loaded_scenarios, 2);
      await assert.rejects(lab.loadScenario("parkmall-full", "tester"), refused(409));
      const events = (await sensing.currentSnapshot()).events;
      assert.deepEqual([...new Set(events.map((e) => [e.category, e.route_id].join()))], ["flooding,"]);
    } finally {
      BUNDLED_DATASET.routes.push(...routes);
      installDataset(TEST_DATASET);
      installDataset(BUNDLED_DATASET);
    }
  });
});

describe("interest page", () => {
  const form = { name: "A", email: "a@example.com", adult: true, agrees_to_contact: true };
  it("stays closed until it is switched on", async () => {
    await assert.rejects(interest.submitInterest(form), refused(403));
    process.env.KOMYUT_INTEREST = "on";
    await assert.rejects(interest.submitInterest({ ...form, agrees_to_contact: false }), refused(400));
    await interest.submitInterest(form);
    await interest.submitInterest({ ...form, name: "B" });
    delete process.env.KOMYUT_INTEREST;
    const saved = await store.listDocuments<{ name: string }>("interest");
    assert.deepEqual(saved.map((s) => s.name), ["B"], "the same email updates its sign-up");
    assert.ok(!JSON.stringify(await store.read((db) => db)).includes("a@example.com"));
    assert.deepEqual(await interest.deleteInterest(null, "tester"), { removed: 1 });
    assert.deepEqual(await store.listDocuments("interest"), []);
  });
});
