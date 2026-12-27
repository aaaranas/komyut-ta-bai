import { expect, test, type APIRequestContext, type Page } from "@playwright/test";
import { TEST_DATASET } from "../src/core/transit/fixture";
import { toGeoJson } from "../src/core/transit/geojson";

const LAB = { "x-komyut-lab-key": "e2e-key" };
const TRIP = "/plan?from=mybus-talisay-city-hall&to=mybus-sm-city-cebu";

/** The app ships with the Cebu BRT only. Other trips are tested on invented ones, uploaded the way a researcher would. */
async function useTestRoutes(request: APIRequestContext) {
  const text = JSON.stringify(toGeoJson(TEST_DATASET).routes);
  const upload = await request.post("/api/lab/dataset", { headers: LAB, data: { mode: "merge", routes: { name: "test-routes.geojson", text } } });
  const { stored, snapshot } = await upload.json();
  expect(stored).toBe(true);
  const activated = await request.patch("/api/lab/dataset", { headers: LAB, data: { id: snapshot.id, action: "activate" } });
  expect(activated.ok()).toBe(true);
}

/** Map tiles come from other hosts, which tests shouldn't depend on. */
test.beforeEach(async ({ page, request }) => {
  await page.route(/openstreetmap|openfreemap|arcgisonline/, (route) => route.abort());
  await request.delete("/api/lab/scenarios", { headers: LAB });
});

async function welcome(page: Page, agree: boolean) {
  const dialog = page.getByRole("dialog");
  await expect(dialog).toBeVisible();
  if (agree) await dialog.getByRole("checkbox", { name: /18 or older/ }).check();
  await dialog.getByRole("button", { name: agree ? "Agree and continue" : /Just plan trips/ }).click();
  await expect(dialog).toBeHidden();
}

async function replay(request: APIRequestContext, id: string) {
  const response = await request.post("/api/lab/scenarios", { headers: LAB, data: { scenario_id: id } });
  expect(response.ok()).toBe(true);
}

/** Sharing starts switched off, so reporting is turned on first. */
async function sendFloodReport(page: Page, stop: string) {
  await page.goto(`/report?stop=${stop}`);
  await welcome(page, true);
  await page.getByRole("button", { name: "Turn on reporting" }).click();
  await page.getByRole("button", { name: /^Flooding/ }).click();
  await page.getByRole("button", { name: "Vehicles can pass" }).click();
  await page.getByRole("button", { name: "Send report" }).click();
  await expect(page.getByText("Pending", { exact: true }).first()).toBeVisible();
}

test("ships with MyBus, its fares, and how often it runs", async ({ page }) => {
  const day = new Date(Date.now() + 86_400_000).toISOString().slice(0, 10);
  await page.goto(`/plan?from=mybus-anjo-world&to=mybus-sm-city-cebu&when=${day}T12:00`);
  await welcome(page, false);
  await expect(page.getByText("₱65").first()).toBeVisible();
  // 20% off ₱65 and ₱45.
  await expect(page.getByText("₱52 student, senior, PWD")).toBeVisible();
  await page.goto("/routes/mybus-2-northbound");
  await expect(page.getByText("₱36 flat for students, senior citizens, and PWDs")).toBeVisible();
  await expect(page.getByText(/every 20 min, 46 trips a day/)).toBeVisible();
  await expect(page.getByText("6:20 AM")).toHaveCount(0);
});

test("ships with the Cebu BRT and charges its printed fare", async ({ page }) => {
  // Noon tomorrow: the BRT runs from 6 AM to 11 PM.
  const day = new Date(Date.now() + 86_400_000).toISOString().slice(0, 10);
  await page.goto(`/plan?from=cbrt-it-park&to=cbrt-capitol&when=${day}T12:00`);
  await welcome(page, false);
  await expect(page.getByText("₱15.66").first()).toBeVisible();
  // Trip search offers only stops on a route.
  await page.goto("/");
  await page.getByRole("combobox", { name: "From" }).fill("no such place");
  await expect(page.getByText("No stop on our routes matches.")).toBeVisible();
  await page.getByRole("combobox", { name: "From" }).fill("cebu south bus terminal");
  await expect(page.getByRole("option", { name: /^South Bus Terminal, CSBT/ })).toBeVisible();
  await page.goto("/routes");
  await page.getByRole("link", { name: /CIBUS Southbound/ }).first().click();
  await expect(page.getByRole("definition").filter({ hasText: "₱15 first 5 km + ₱2.65/km" })).toBeVisible();
  await expect(page.getByText(/an estimate/).first()).toBeVisible();
});

test("lets a researcher draw a route on the map, and only a researcher", async ({ page, request }) => {
  expect((await request.get("/api/lab/routes")).status()).toBe(401);
  expect((await request.post("/api/lab/routes/line", { data: { points: [] } })).status()).toBe(401);

  // The road service is another host. This answers with a line that bows east between each pair of points.
  await page.route("**/api/lab/routes/line", async (route) => {
    const { points } = route.request().postDataJSON() as { points: { lat: number; lng: number }[] };
    const legs = points.slice(1).map((to, i) => {
      const from = points[i];
      return { line: [[from.lng, from.lat], [Math.max(from.lng, to.lng) + 0.002, (from.lat + to.lat) / 2], [to.lng, to.lat]], km: 2, car_minutes: 5 };
    });
    await route.fulfill({ json: { legs, off_road_m: points.map(() => 0), streets: points.map(() => "Test Street") } });
  });
  await page.addInitScript(() => localStorage.setItem("komyut-lab-key", "e2e-key"));
  await page.goto("/lab");
  await welcome(page, false);
  await page.getByRole("link", { name: "Make and edit routes" }).click();
  await page.getByRole("button", { name: "New route" }).click();

  await page.getByLabel("Route number").fill("00X");
  await page.getByLabel("Minimum fare").fill("13");
  await page.getByLabel("Covers first").fill("4");
  await page.getByLabel("Then per km").fill("1.8");
  await expect(page.getByText("10 km is ₱23.80")).toBeVisible();
  await page.getByText("Find an existing stop by name instead").click();
  await page.getByLabel("Existing stop", { exact: true }).fill("Parkmall");
  await page.getByRole("option").first().getByRole("button").click();
  // A tap on the map pins a new stop, named after its street.
  await expect(page.getByRole("button", { name: /^Stop 1:/ })).toBeVisible();
  const map = page.getByRole("region", { name: "Map for pinning stops" }).first();
  await map.scrollIntoViewIfNeeded();
  await page.waitForTimeout(800); // the map moves to the stop just added
  await map.click({ position: { x: 60, y: 300 } });
  await expect(page.getByRole("button", { name: "Stop 2: Test Street" })).toBeVisible();
  await expect(page.getByText("2.0 km")).toBeVisible();
  await page.getByLabel("Or paste a location").fill("https://www.google.com/maps/@10.2968,123.8936,17z");
  await page.getByRole("button", { name: "Pin it" }).click();
  await expect(page.getByRole("button", { name: "Stop 3: Test Street 2" })).toBeVisible();
  await expect(page.getByText("4.0 km")).toBeVisible();
  await page.getByLabel("First trip").fill("00:00");
  await page.getByLabel("Last trip").fill("23:59");
  await page.getByLabel("Minutes between vehicles").fill("8");
  const save = page.getByRole("button", { name: "Save route" });
  await expect(save).toBeDisabled();
  await page.getByLabel("Minutes end to end").fill("25");

  // An unfinished route survives a reload.
  await page.reload();
  await expect(page.getByLabel("Route number")).toHaveValue("00X");
  await save.click();
  await expect(page.getByText(/^Saved: Jeepney 00X · .* – Test Street 2$/)).toBeVisible();

  await page.goto("/routes");
  await expect(page.getByText(/Test Street/).first()).toBeVisible();
  await page.goto("/lab/routes");
  await page.getByRole("listitem").filter({ hasText: "00X" }).getByRole("button", { name: "Edit" }).click();
  await expect(page.getByText("This is the saved line.")).toBeVisible();
  await page.getByRole("button", { name: "All routes" }).click();
  await page.getByRole("button", { name: /^Delete Jeepney 00X/ }).click();
  await page.getByRole("button", { name: "Delete route" }).click();
  await expect(page.getByRole("listitem").filter({ hasText: "00X" })).toHaveCount(0);
});

test("shows Google traffic only when asked, and says when it fails", async ({ page }) => {
  test.skip(!process.env.NEXT_PUBLIC_GOOGLE_MAPS_KEY, "Built without a Google key");
  const asked: string[] = [];
  let working = false;
  const pixel = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==", "base64");
  await page.route("https://tile.googleapis.com/**", (route) => {
    const { pathname } = new URL(route.request().url());
    asked.push(pathname);
    if (!working) return route.fulfill({ status: 403, json: {} });
    if (pathname.endsWith("createSession")) return route.fulfill({ json: { session: "s", expiry: String(Math.floor(Date.now() / 1000) + 86_400) } });
    if (pathname.endsWith("viewport")) return route.fulfill({ json: { copyright: "Map data ©2026 Google" } });
    return route.fulfill({ contentType: "image/png", body: pixel });
  });
  await page.goto("/map");
  await welcome(page, false);
  const button = page.getByRole("button", { name: "Traffic", exact: true });
  await expect(button).toBeVisible();
  expect(asked).toEqual([]);

  await button.click();
  await expect(page.getByText("Google traffic can't be loaded right now.")).toBeVisible();
  await expect(button).toHaveAttribute("aria-pressed", "false");

  working = true;
  await button.click();
  await expect(button).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByText("Map data ©2026 Google")).toBeVisible();
  await expect(page.getByText("Road traffic from Google")).toBeVisible();
  await expect.poll(() => asked.some((path) => path.startsWith("/v1/2dtiles/"))).toBe(true);
  await page.getByRole("button", { name: "Streets" }).click();
  await expect(page.getByText("Road traffic from Google")).toBeHidden();
});

test.describe("with routes", () => {
  test.beforeAll(({ request }) => useTestRoutes(request));

  test("plans a trip without an account, saves it, and rides it", async ({ page }) => {
    await page.goto("/");
    await welcome(page, false);
    await page.getByRole("combobox", { name: "From" }).fill("Talisay City Hall");
    await page.getByRole("option").first().click();
    await page.getByRole("combobox", { name: "To" }).fill("SM City Cebu");
    await page.getByRole("option").first().click();
    await page.getByRole("button", { name: "Find route" }).click();

    const options = page.getByRole("region", { name: "Route options" });
    await expect(options.getByText("Fastest")).toBeVisible();
    await expect(options.getByText("Lowest fare")).toBeVisible();
    await page.getByRole("button", { name: "Save trip" }).click();
    await expect(page.getByRole("button", { name: "Saved" })).toBeVisible();

    await page.getByRole("button", { name: "Start trip" }).click();
    await expect(page).toHaveURL(/\/trip$/);
    await page.getByRole("button", { name: "I'm on this ride" }).first().click();
    await expect(page.getByRole("button", { name: /Tap when you get off/ })).toBeVisible();
    await page.getByRole("region", { name: "Active trip" }).getByRole("button", { name: "End trip" }).click();
    await expect(page.getByRole("heading", { name: "No active trip" })).toBeVisible();

    await page.goto("/");
    await expect(page.getByRole("heading", { name: "Saved trips" })).toBeVisible();
  });

  test("reports a flood, sees it pending, and withdraws it", async ({ page }) => {
    await sendFloodReport(page, "mybus-sm-city-cebu");

    await page.goto("/me");
    await page.getByRole("button", { name: "Withdraw" }).click();
    await expect(page.getByText("Withdrawn").first()).toBeVisible();
  });

  test("offers another route when a verified closure hits the trip", async ({ page, request }) => {
    await page.goto(TRIP);
    await welcome(page, false);
    await page.getByRole("button", { name: "Start trip" }).click();
    await expect(page).toHaveURL(/\/trip$/);
    await replay(request, "talisay-flood");
    await page.reload();

    const dialog = page.getByRole("dialog");
    await expect(dialog.getByRole("heading", { name: "New problem on your trip" })).toBeVisible();
    await dialog.getByRole("button", { name: /Keep my route|OK/ }).click();
    await expect(dialog).toBeHidden();

    await page.goto("/alerts");
    await expect(page.getByText("Verified").first()).toBeVisible();
  });

  test("shows my phone moving on the live map, and shares only its stop", async ({ page, context, browser }) => {
    await context.grantPermissions(["geolocation"]);
    await context.setGeolocation({ latitude: 10.2547, longitude: 123.8294, accuracy: 12 });
    await page.goto("/map");
    await welcome(page, true);
    const dot = page.getByRole("img", { name: "Your phone" });
    await expect(dot).toHaveCount(0);
    await page.getByRole("button", { name: "Show my phone on the map" }).click();
    await expect(dot).toBeVisible();
    await expect(page.getByText("accurate to about 12 m. Only you can see it.")).toBeVisible();

    // Dragging stops the map from following, so the dot itself has to move.
    const map = (await page.getByRole("region", { name: "Live map of Metro Cebu transit" }).boundingBox())!;
    await page.waitForTimeout(1000);
    await page.mouse.move(map.x + 100, map.y + 300);
    await page.mouse.down();
    await page.mouse.move(map.x + 130, map.y + 330, { steps: 5 });
    await page.mouse.up();
    await page.waitForTimeout(1000);
    const before = (await dot.boundingBox())!;
    await context.setGeolocation({ latitude: 10.2557, longitude: 123.8294, accuracy: 12 });
    await expect.poll(async () => (await dot.boundingBox())!.y).toBeLessThan(before.y - 10);

    // Riding with sharing on: another phone sees the vehicle, and it goes when the trip ends, even after a reload.
    await page.goto("/me");
    await page.getByRole("switch", { name: /on this ride/ }).click();
    await page.goto(TRIP);
    await page.getByRole("button", { name: "Start trip" }).click();
    const shared = page.waitForRequest((request) => request.url().endsWith("/api/rides") && request.method() === "POST");
    await page.getByRole("button", { name: "I'm on this ride" }).first().click();
    expect((await shared).postData()).not.toMatch(/10\.25|123\.8/);
    const other = await browser.newContext({ serviceWorkers: "block" });
    const view = await other.newPage();
    await view.route(/openstreetmap|openfreemap|arcgisonline/, (route) => route.abort());
    await view.goto("/map");
    await welcome(view, false);
    await expect(view.getByText(/1 shared ride\./)).toBeVisible();
    await page.reload();
    await expect(page.getByRole("button", { name: /Tap when you get off/ })).toBeVisible();
    await page.getByRole("region", { name: "Active trip" }).getByRole("button", { name: "End trip" }).click();
    await expect(async () => {
      await view.reload();
      await expect(view.getByText(/0 shared rides\./)).toBeVisible({ timeout: 2000 });
    }).toPass();
    await other.close();
  });

  test("says when location is blocked", async ({ page }) => {
    await page.goto("/map");
    await welcome(page, false);
    await page.getByRole("button", { name: "Show my phone on the map" }).click();
    await expect(page.getByText(/Location is blocked for this site/)).toBeVisible();
  });

  test("deletes the account and everything in it", async ({ page }) => {
    await sendFloodReport(page, "mybus-parkmall");
    await page.goto("/me");
    await expect(page.getByText("Your reports (1)")).toBeVisible();
    await page.getByRole("button", { name: "Delete my data and account" }).click();
    await page.getByRole("button", { name: "Delete everything" }).click();
    await expect(page.getByText("Everything was deleted.")).toBeVisible();
  });

  test("every screen loads without errors or sideways scrolling", async ({ page }) => {
    const errors: string[] = [];
    page.on("pageerror", (error) => {
      // The config blocks service workers, which the registration script trips over.
      if (!error.message.includes("'waiting'")) errors.push(error.message);
    });
    page.on("console", (message) => {
      // Blocked tiles are expected here.
      if (message.type() === "error" && !/Failed to load resource|AJAXError|Failed to fetch/.test(message.text())) errors.push(message.text());
    });
    await page.goto("/");
    await welcome(page, false);
    for (const path of ["/", TRIP, "/map", "/routes", "/routes/test-direct", "/report", "/alerts", "/me", "/about", "/interest", "/trip", "/lab", "/lab/routes"]) {
      await page.goto(path);
      await expect(page.getByRole("heading", { level: 1 }).first()).toBeVisible();
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
      expect(overflow, `${path} scrolls sideways`).toBeLessThanOrEqual(0);
    }
    expect(errors).toEqual([]);
  });
});
