/**
 * Integrity checks for the bundled dataset, the same ones an upload must pass
 * (src/core/transit/validate.ts). Run with: npm run validate [-- --verbose].
 * Exits non-zero if any check fails.
 */
import { BUNDLED_DATASET } from "../src/core/transit/catalog";
import { printReport } from "./print-report";
import { normalizeNetwork } from "../src/core/transit/normalize";
import { inMetroCebu, routeScope } from "../src/core/transit/scope";
import { validateDataset } from "../src/core/transit/validate";

const report = validateDataset(BUNDLED_DATASET);
printReport(report, process.argv.includes("--verbose"));

// Metro Cebu scope: informational, because out-of-scope records are kept.
const network = normalizeNetwork(BUNDLED_DATASET.stops, BUNDLED_DATASET.routes, BUNDLED_DATASET.transfers);
const inScope = new Set(network.stops.filter(inMetroCebu).map((stop) => stop.id));
const scopeOf = network.routes.map((route) => ({ route, scope: routeScope(route, (id) => inScope.has(id)) }));
const listed = (scope: "partial" | "out") => scopeOf.filter((r) => r.scope === scope).map((r) => r.route.id);
console.log(`Metro Cebu scope: ${inScope.size} stops in, ${network.stops.length - inScope.size} out.`);
console.log(`  Routes planned only between their Metro Cebu stops: ${listed("partial").join(", ") || "none"}`);
console.log(`  Routes listed but not planned: ${listed("out").join(", ") || "none"}`);

if (report.errors.length > 0) process.exit(1);
