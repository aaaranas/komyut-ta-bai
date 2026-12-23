import { existsSync } from "node:fs";
import { defineConfig, devices } from "@playwright/test";

const PORT = Number(process.env.E2E_PORT ?? 3210);
/** A browser some cloud machines ship; elsewhere Playwright uses its own. */
const BUNDLED_CHROMIUM = "/opt/pw-browsers/chromium";

/**
 * Smoke tests on the production build at phone size: npm run build, then npm
 * run e2e. Reports go to a throwaway folder, never to a real store.
 */
export default defineConfig({
  testDir: "e2e",
  fullyParallel: false,
  workers: 1,
  forbidOnly: Boolean(process.env.CI),
  use: {
    ...devices["Pixel 7"],
    baseURL: `http://localhost:${PORT}`,
    serviceWorkers: "block",
    launchOptions: existsSync(BUNDLED_CHROMIUM) ? { executablePath: BUNDLED_CHROMIUM } : {},
  },
  webServer: {
    command: `npm start -- -p ${PORT}`,
    url: `http://localhost:${PORT}/api/health`,
    reuseExistingServer: false,
    env: {
      DATABASE_URL: "",
      AUTH_GOOGLE_ID: "",
      AUTH_GOOGLE_SECRET: "",
      KOMYUT_WEATHER: "off",
      KOMYUT_DEMO: "on",
      KOMYUT_INTEREST: "on",
      KOMYUT_LAB_KEY: "e2e-key",
      KOMYUT_DATA_DIR: `test-results/store-${process.pid}`,
    },
  },
});
