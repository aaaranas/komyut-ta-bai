/**
 * Checks QGIS layers without a server, and writes the bundled dataset as
 * layers to start from. Same rules as the console's import.
 *
 *   npm run dataset -- export <folder>
 *   npm run dataset -- check --stops stops.geojson --routes routes.geojson [--replace] [--verbose]
 */
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { basename, join } from "node:path";
import { BUNDLED_DATASET } from "../src/core/transit/catalog";
import { toGeoJson } from "../src/core/transit/geojson";
import { buildDataset } from "../src/server/dataset";
import { printReport } from "./print-report";

const USAGE = "Usage: npm run dataset -- export <folder> | check --stops <file> --routes <file> [--replace] [--verbose]";

async function main() {
  const [command, ...args] = process.argv.slice(2);
  if (command === "export" && args[0]) {
    const layers = toGeoJson(BUNDLED_DATASET);
    await mkdir(args[0], { recursive: true });
    for (const layer of ["stops", "routes"] as const) {
      const path = join(args[0], `${layer}.geojson`);
      await writeFile(path, JSON.stringify(layers[layer], null, 1), { flag: "wx" });
      console.log(`Wrote ${path}`);
    }
    return;
  }
  if (command === "check") {
    const read = async (flag: string) => {
      const at = args.indexOf(flag);
      return at < 0 ? undefined : { name: basename(args[at + 1]), text: await readFile(args[at + 1], "utf8") };
    };
    const [stops, routes] = [await read("--stops"), await read("--routes")];
    if (!stops && !routes) throw new Error(USAGE);
    const { report } = buildDataset({ mode: args.includes("--replace") ? "replace" : "merge", stops, routes }, BUNDLED_DATASET);
    printReport(report, args.includes("--verbose"));
    if (report.errors.length > 0) process.exitCode = 1;
    return;
  }
  throw new Error(USAGE);
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
});
