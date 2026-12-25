import { createHash } from "node:crypto";
import { BUNDLED_DATASET, activeDataset, datasetVersion, installDataset, type DatasetPayload } from "@/core/transit/catalog";
import { parseRoutes, parseStops, toGeoJson } from "@/core/transit/geojson";
import { validateDataset, type DatasetRecords, type ValidationIssue, type ValidationReport } from "@/core/transit/validate";
import { audit } from "@/server/audit";
import { HttpError } from "@/server/http";
import { store, type DatasetSnapshotRecord } from "@/server/store";
import { oneOf, trimmed } from "@/server/validation";

const CHECK_MS = 10_000;
let checkedAt = 0;
let checking: Promise<void> = Promise.resolve();

/**
 * Makes the active snapshot the one this process plans with; other instances
 * follow within seconds. Requests that arrive during a check wait for it, so
 * none is answered from the wrong dataset after a restart.
 */
export function ensureDataset(force = false): Promise<void> {
  if (force || Date.now() - checkedAt >= CHECK_MS) {
    checkedAt = Date.now();
    checking = loadActiveDataset().catch((error) => {
      checkedAt = 0; // try again on the next request
      throw error;
    });
  }
  return checking;
}

async function loadActiveDataset(): Promise<void> {
  const id = await store.read((db) => db.datasets.find((snapshot) => snapshot.active)?.id ?? null);
  if (id === null) return installDataset(BUNDLED_DATASET);
  if (id === datasetVersion()) return;
  const payload = await store.getDocument<DatasetPayload>("dataset", id);
  if (payload) installDataset(payload);
  else console.error(`Dataset snapshot ${id} is active but its records are missing; keeping ${datasetVersion()}.`);
}

export interface DatasetFile {
  name: string;
  text: string;
}

export interface DatasetUpload {
  stops?: DatasetFile;
  routes?: DatasetFile;
  /** "merge" updates and adds records by id; "replace" uses only the uploaded layers. */
  mode: "merge" | "replace";
}

function parseFile(file: DatasetFile, issues: ValidationIssue[]): unknown {
  try {
    return JSON.parse(file.text);
  } catch {
    issues.push({ level: "error", code: "not_geojson", message: `${file.name} is not valid JSON.` });
    return null;
  }
}

const mergeById = <T extends { id: string }>(current: readonly T[], uploaded: readonly T[]): T[] => {
  const incoming = new Set(uploaded.map((item) => item.id));
  return [...current.filter((item) => !incoming.has(item.id)), ...uploaded];
};

/** Reads the layers and runs every check; used by both the admin page and the CLI. */
export function buildDataset(upload: DatasetUpload, current: DatasetRecords): { records: DatasetRecords; report: ValidationReport } {
  const issues: ValidationIssue[] = [];
  const stopLayer = upload.stops && parseFile(upload.stops, issues);
  const routeLayer = upload.routes && parseFile(upload.routes, issues);
  const stops = stopLayer ? parseStops(stopLayer) : { stops: [], issues: [] };
  const routes = routeLayer ? parseRoutes(routeLayer) : { routes: [], geometry: {}, issues: [] };
  issues.push(...stops.issues, ...routes.issues);
  // Repeats inside one file would vanish in a merge, so they are caught on the uploaded records.
  const merge = upload.mode === "merge";
  if (merge) {
    for (const [kind, items] of [["Stop", stops.stops], ["Route", routes.routes]] as const) {
      const ids = items.map((item) => item.id);
      for (const id of new Set(ids.filter((id, i) => ids.indexOf(id) !== i))) {
        issues.push({ level: "error", code: "duplicate_id", message: `${kind} id "${id}" is used more than once in the file.` });
      }
    }
  }
  const nextStops = merge ? mergeById(current.stops, stops.stops) : stops.stops;
  const ids = new Set(nextStops.map((stop) => stop.id));
  const records: DatasetRecords = {
    stops: nextStops,
    routes: merge ? mergeById(current.routes, routes.routes) : routes.routes,
    // Curated transfers carry over wherever both of their stops still exist.
    transfers: current.transfers.filter((t) => ids.has(t.from_stop_id) && ids.has(t.to_stop_id)),
    geometry: merge
      ? {
          ...Object.fromEntries(Object.entries(current.geometry).filter(([id]) => !routes.routes.some((r) => r.id === id))),
          ...routes.geometry,
        }
      : routes.geometry,
  };
  const report = validateDataset(records);
  return { records, report: { ...report, errors: [...issues, ...report.errors] } };
}

const describeFile = (file: DatasetFile) => ({
  name: file.name.slice(0, 120),
  sha256: createHash("sha256").update(file.text).digest("hex"),
  bytes: Buffer.byteLength(file.text),
});

function readFile(raw: unknown): DatasetFile | undefined {
  const file = raw as Partial<DatasetFile> | undefined;
  return file && typeof file.text === "string" && file.text !== "" ? { name: trimmed(file.name, 120) || "layer.geojson", text: file.text } : undefined;
}

/** Checks an upload and, unless it is a dry run or has errors, stores it as a dated snapshot. */
export async function uploadDataset(body: Record<string, unknown>, actor: string) {
  await ensureDataset(true);
  const mode = oneOf(body.mode, ["merge", "replace"] as const) ? body.mode : "merge";
  const upload: DatasetUpload = { mode, stops: readFile(body.stops), routes: readFile(body.routes) };
  if (!upload.stops && !upload.routes) throw new HttpError(400, "Choose a stops layer, a routes layer, or both.");
  if (mode === "replace" && (!upload.stops || !upload.routes)) {
    throw new HttpError(400, "Replacing the dataset needs both layers.");
  }
  const { records, report } = buildDataset(upload, activeDataset());
  if (report.errors.length > 0 || body.dry_run === true) return { stored: false as const, report };
  const files = [upload.stops, upload.routes].filter((file) => file !== undefined).map(describeFile);
  const snapshot = await storeSnapshot(records, { report, files, note: trimmed(body.note, 200), how: mode }, actor);
  return { stored: true as const, report, snapshot };
}

/** Stores checked records as a dated snapshot. The planner uses it only once it is activated. */
export async function storeSnapshot(
  records: DatasetRecords,
  { report, files, note, how }: Pick<DatasetSnapshotRecord, "report" | "files" | "note"> & { how: string },
  actor: string
): Promise<DatasetSnapshotRecord> {
  const now = new Date();
  const id = `ds-${now.toISOString().slice(0, 19).replace(/[-:T]/g, "")}-${crypto.randomUUID().slice(0, 6)}`;
  const payload: DatasetPayload = { version: id, ...records };
  const snapshot: DatasetSnapshotRecord = {
    id,
    uploaded_at: now.toISOString(),
    uploaded_by: actor,
    note,
    files,
    report,
    active: false,
    frozen: false,
  };
  // The records first: a snapshot row must never point at nothing.
  await store.putDocument("dataset", id, payload);
  await store.write((db) => {
    db.datasets.push(snapshot);
    audit(db, actor, "dataset.upload", `${id}: ${report.summary.stops} stops, ${report.summary.routes} routes (${how})`);
  });
  return snapshot;
}

export async function changeDataset(body: Record<string, unknown>, actor: string) {
  const { id, action } = body;
  if (typeof id !== "string" || !oneOf(action, ["activate", "freeze", "unfreeze", "delete"] as const)) {
    throw new HttpError(400, "Choose a snapshot and an action.");
  }
  await store.write((db) => {
    const frozen = db.datasets.find((snapshot) => snapshot.frozen);
    const target = db.datasets.find((snapshot) => snapshot.id === id);
    if (action === "activate") {
      if (frozen && frozen.id !== id) throw new HttpError(409, "A snapshot is frozen for the evaluation. Unfreeze it first.");
      if (!target && id !== BUNDLED_DATASET.version) throw new HttpError(404, "Snapshot not found.");
      for (const snapshot of db.datasets) snapshot.active = snapshot.id === id;
    } else {
      if (!target) throw new HttpError(404, "Snapshot not found.");
      if (action === "freeze") {
        if (!target.active) throw new HttpError(409, "Activate the snapshot before freezing it.");
        target.frozen = true;
      } else if (action === "unfreeze") {
        target.frozen = false;
      } else {
        if (target.active || target.frozen) throw new HttpError(409, "The active or frozen snapshot can't be deleted.");
        db.datasets = db.datasets.filter((snapshot) => snapshot.id !== id);
      }
    }
    audit(db, actor, `dataset.${action}`, id);
  });
  if (action === "delete") await store.deleteDocument("dataset", id);
  await ensureDataset(true);
  return listDatasets();
}

/** Verified share of the active dataset by mode, and every stored snapshot. */
export async function listDatasets() {
  await ensureDataset(true);
  const { stops, routes, version } = activeDataset();
  const modes = [...new Set(routes.map((route) => route.mode))].map((mode) => {
    const own = routes.filter((route) => route.mode === mode);
    return { mode, routes: own.length, verified: own.filter((route) => !route.unverified).length };
  });
  const snapshots = await store.read((db) => [...db.datasets].sort((a, b) => b.uploaded_at.localeCompare(a.uploaded_at)));
  return {
    active: { version, stops: stops.length, routes: routes.length, modes, no_tier: routes.filter((r) => !r.source_tier).length },
    snapshots,
  };
}

export const exportLayers = () => toGeoJson(activeDataset());
