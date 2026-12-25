import { activeDataset } from "@/core/transit/catalog";
import { applyDraft, draftProblems, readDraft, readLine } from "@/core/transit/route-draft";
import { validateDataset, type DatasetRecords } from "@/core/transit/validate";
import { changeDataset, ensureDataset, storeSnapshot } from "@/server/dataset";
import { HttpError } from "@/server/http";
import { store } from "@/server/store";

const isFrozen = () => store.read((db) => db.datasets.some((snapshot) => snapshot.frozen));

/** What the route maker starts from: the active dataset, and whether it may change. */
export async function routeMakerData() {
  await ensureDataset(true);
  const [frozen, storage] = await Promise.all([isFrozen(), store.storageMode()]);
  return { dataset: activeDataset(), frozen, storage };
}

async function startChange(): Promise<void> {
  await ensureDataset(true);
  if (await isFrozen()) throw new HttpError(409, "The dataset is frozen for the evaluation. Unfreeze it under Dataset first.");
}

async function publish(records: DatasetRecords, note: string, actor: string) {
  const report = validateDataset(records);
  if (report.errors.length > 0) throw new HttpError(400, report.errors.map((issue) => issue.message).join(" "));
  const snapshot = await storeSnapshot(records, { report, files: [], note, how: "route maker" }, actor);
  await changeDataset({ id: snapshot.id, action: "activate" }, actor);
  return report;
}

/** Saves a drawn route as a new snapshot and puts it in use. */
export async function saveRoute(body: Record<string, unknown>, actor: string) {
  const draft = readDraft(body.draft);
  const line = readLine(body.line);
  if (!draft || line === undefined) throw new HttpError(400, "That route can't be read.");
  const problems = draftProblems(draft);
  if (problems.length > 0) throw new HttpError(400, problems.join(" "));
  await startChange();
  const current = activeDataset();
  if (draft.id !== null && !current.routes.some((route) => route.id === draft.id)) throw new HttpError(404, "This route was deleted meanwhile.");
  const today = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Manila" }).format(new Date());
  const { records, route_id } = applyDraft(draft, line, current, today);
  const { name } = records.routes.find((route) => route.id === route_id)!;
  const report = await publish(records, `${draft.id ? "Changed" : "Added"} ${name}`.slice(0, 200), actor);
  const about = `"${route_id}"`;
  return { route_id, name, warnings: report.warnings.filter((issue) => issue.message.includes(about)).map((issue) => issue.message) };
}

/** Takes a route out of the dataset. Its stops stay, and so does the snapshot that had it. */
export async function deleteRoute(id: string, actor: string) {
  await startChange();
  const { stops, routes, transfers, geometry } = activeDataset();
  const route = routes.find((item) => item.id === id);
  if (!route) throw new HttpError(404, "Route not found.");
  const kept = Object.fromEntries(Object.entries(geometry).filter(([key]) => key !== id));
  await publish({ stops, routes: routes.filter((item) => item !== route), transfers, geometry: kept }, `Deleted ${route.name}`.slice(0, 200), actor);
  return { deleted: id };
}
