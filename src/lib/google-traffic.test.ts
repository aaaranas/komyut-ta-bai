import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { copyrightUrl, createTrafficSession, trafficAvailable, trafficTiles } from "@/lib/google-traffic";

describe("Google traffic tiles", () => {
  it("is off without a key", () => {
    assert.equal(trafficAvailable, false);
  });

  it("asks for a road map with the traffic layer and reads the expiry in seconds", async () => {
    let sent: { url: string; body: Record<string, unknown> } | null = null;
    const session = await createTrafficSession("k", async (url, init) => {
      sent = { url: String(url), body: JSON.parse(String(init?.body)) };
      return Response.json({ session: "s/1", expiry: "1800000000" });
    });
    assert.deepEqual(session, { token: "s/1", expires_at: 1_800_000_000_000 });
    assert.equal(sent!.url, "https://tile.googleapis.com/v1/createSession?key=k");
    assert.equal(sent!.body.mapType, "roadmap");
    assert.deepEqual(sent!.body.layerTypes, ["layerTraffic"]);
    assert.deepEqual(trafficTiles(session, "k"), ["https://tile.googleapis.com/v1/2dtiles/{z}/{x}/{y}?session=s%2F1&key=k"]);
  });

  it("reports a refused key", async () => {
    await assert.rejects(createTrafficSession("bad", async () => new Response("", { status: 403 })), /403/);
  });

  it("asks for the credit with a whole zoom level", () => {
    const url = new URL(copyrightUrl({ token: "s", expires_at: 0 }, { zoom: 11.6, north: 10.4, south: 10.2, east: 124, west: 123.8 }, "k"));
    assert.equal(url.pathname, "/tile/v1/viewport");
    assert.equal(url.searchParams.get("zoom"), "12");
    assert.equal(url.searchParams.get("west"), "123.8");
  });
});
