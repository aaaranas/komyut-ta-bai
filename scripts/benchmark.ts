/**
 * Response times against the study's targets: route queries with a median of at
 * most 1 s and a 95th percentile of at most 10 s.
 *
 *   npm run bench                               planner only
 *   npm run bench -- --url http://localhost:3000 [--clients 100] [--seconds 20]
 *
 * With --url, simulated phones also poll the live conditions. Use your own
 * server; it exits non-zero when a target is missed or a request fails.
 */
import { planOptions } from "../src/core/planner";
import { allRoutes, scopedStops } from "../src/core/transit/catalog";
import { quantile } from "../src/core/evaluation/stats";

const MEDIAN_TARGET_MS = 1_000;
const P95_TARGET_MS = 10_000;
const PLANS = 200;

const flag = (name: string) => {
  const at = process.argv.indexOf(`--${name}`);
  return at < 0 ? undefined : process.argv[at + 1];
};

/** Prints the distribution and says whether it meets the targets. */
function summarize(label: string, times: number[]): boolean {
  const sorted = [...times].sort((a, b) => a - b);
  const at = (q: number) => quantile(sorted, q) ?? Infinity;
  const met = at(0.5) <= MEDIAN_TARGET_MS && at(0.95) <= P95_TARGET_MS;
  console.log(
    `${label}: ${times.length} runs, median ${at(0.5).toFixed(0)} ms, p95 ${at(0.95).toFixed(0)} ms, ` +
      `slowest ${Math.max(...times).toFixed(0)} ms. ${met ? "Within target" : "MISSES TARGET"}`
  );
  return met;
}

/** A repeatable sequence, so two runs plan the same trips. */
function sequence(seed: number) {
  let state = seed;
  return (below: number) => {
    state = (state * 48271) % 2147483647;
    return state % below;
  };
}

function benchmarkPlanner(): boolean {
  if (allRoutes().length === 0) {
    console.log("Route query: skipped, the bundled dataset has no routes yet.");
    return true;
  }
  const stops = scopedStops();
  const next = sequence(2026);
  const times: number[] = [];
  for (let i = 0; i < PLANS; i++) {
    const [origin, destination] = [stops[next(stops.length)].id, stops[next(stops.length)].id];
    const started = performance.now();
    planOptions({ origin, destination, depart: { minutes: 8 * 60, dow: 1 } });
    times.push(performance.now() - started);
  }
  return summarize("Route query (all three rankings)", times);
}

async function loadTest(base: string, clients: number, seconds: number): Promise<boolean> {
  const url = new URL("/api/conditions", base);
  const until = performance.now() + seconds * 1000;
  const times: number[] = [];
  let failures = 0;
  await Promise.all(
    Array.from({ length: clients }, async (_, i) => {
      // Phones poll once a minute; one a second here stands for many more of them.
      await new Promise((resolve) => setTimeout(resolve, (i / clients) * 1000));
      while (performance.now() < until) {
        const started = performance.now();
        const ok = await fetch(url).then(async (response) => (await response.arrayBuffer(), response.ok), () => false);
        if (ok) times.push(performance.now() - started);
        else failures++;
        await new Promise((resolve) => setTimeout(resolve, 1000));
      }
    })
  );
  console.log(`${clients} clients for ${seconds} s, ${failures} failed requests`);
  return times.length > 0 && summarize("Live conditions", times) && failures === 0;
}

async function main() {
  const url = flag("url");
  const planner = benchmarkPlanner();
  const server = url ? await loadTest(url, Number(flag("clients") ?? 100), Number(flag("seconds") ?? 20)) : true;
  if (!planner || !server) process.exitCode = 1;
}

void main();
