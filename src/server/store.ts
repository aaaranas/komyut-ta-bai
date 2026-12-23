import { constants } from "node:fs";
import { access, mkdir, readdir, readFile, rename, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { FieldValidation, PropagationMark } from "@/core/evaluation/metrics";
import type { OfficialObservation } from "@/core/hazards/types";
import type { ConsentChoices } from "@/core/sensing/consent";
import type { MisuseFlag, Report, ReportLabel, RouteDeviation, SegmentObservation } from "@/core/sensing/types";
import type { StorageMode } from "@/core/snapshot";
import type { ValidationReport } from "@/core/transit/validate";
import { RIDE_SHARING_POLICY } from "@/core/sensing/policy";

/** Metadata kept about a submitted ride trace. Raw GPS fixes never reach the server. */
export interface TraceRecord {
  id: string;
  contributor: string;
  route_id: string;
  submitted_at: string;
  points_total: number;
  points_used: number;
  accepted_segments: number;
  rejected_segments: number;
}

/** A signed-in account. Only salted hashes of the Google subject and email are kept. */
export interface UserRecord {
  id: string;
  subject_hash: string;
  email_hash: string;
  created_at: string;
}

/** Public face of a contributor, kept apart from the account. */
export interface PseudonymRecord {
  pseudonym: string;
  nickname: string;
  user_id: string | null;
  created_at: string;
}

/** Which consent text an account accepted, when, and its current switches. */
export interface ConsentRecord {
  /** `${contributor}:${version}` */
  id: string;
  contributor: string;
  version: string;
  accepted_at: string;
  updated_at: string;
  adult: boolean;
  choices: ConsentChoices;
}

/** Kept even after an account is deleted, so deletion can't lift a suspension. */
export interface SuspensionRecord {
  contributor: string;
  reason: string;
  created_at: string;
}

/** A closed-pilot tester; everything they report is a test report. */
export interface TesterRecord {
  contributor: string;
  role: "reliable" | "unreliable";
  added_at: string;
}

/** Latest approximate position of a shared ride, at stop level. */
export interface SharedRideRecord {
  id: string;
  contributor: string;
  route_id: string;
  stop_id: string;
  updated_at: string;
}

export interface AuditRecord {
  id: string;
  at: string;
  actor: string;
  action: string;
  detail: string;
}

/** One uploaded dataset version. Its records are stored as a document under the same id. */
export interface DatasetSnapshotRecord {
  id: string;
  uploaded_at: string;
  uploaded_by: string;
  note: string;
  files: { name: string; sha256: string; bytes: number }[];
  report: ValidationReport;
  active: boolean;
  frozen: boolean;
}

export interface Database {
  version: 1;
  reports: Report[];
  labels: ReportLabel[];
  official: OfficialObservation[];
  segments: SegmentObservation[];
  traces: TraceRecord[];
  validations: FieldValidation[];
  users: UserRecord[];
  pseudonyms: PseudonymRecord[];
  propagation: PropagationMark[];
  consents: ConsentRecord[];
  suspensions: SuspensionRecord[];
  testers: TesterRecord[];
  flags: MisuseFlag[];
  deviations: RouteDeviation[];
  shared_rides: SharedRideRecord[];
  datasets: DatasetSnapshotRecord[];
  audit: AuditRecord[];
}

/**
 * Data kept out of the main database read: dataset files, which are large, and
 * interest sign-ups, which hold contact details and are never analysed.
 */
export type DocumentCollection = "dataset" | "interest";

const FILE_NAME = "komyut-db.json";
const DAY = 86_400_000;

/**
 * How long contributions are kept: a year, so the evaluation can be reported.
 * KOMYUT_DELETE_DATA_AFTER (a date) then erases everything contributors sent.
 */
export const RETENTION_DAYS = 365;

export const emptyDatabase = (): Database => ({
  version: 1,
  reports: [],
  labels: [],
  official: [],
  segments: [],
  traces: [],
  validations: [],
  users: [],
  pseudonyms: [],
  propagation: [],
  consents: [],
  suspensions: [],
  testers: [],
  flags: [],
  deviations: [],
  shared_rides: [],
  datasets: [],
  audit: [],
});

/** The date after which contributor data is erased, if one is set. */
export function deletionDate(): Date | null {
  const raw = process.env.KOMYUT_DELETE_DATA_AFTER;
  const date = raw ? new Date(raw) : null;
  return date && !Number.isNaN(date.getTime()) ? date : null;
}

export function prune(db: Database, now: Date): void {
  const deleteAfter = deletionDate();
  const studyOver = deleteAfter !== null && now >= deleteAfter;
  if (studyOver) {
    // Accounts go too, so nothing left can be traced to a participant.
    db.pseudonyms = [];
    db.users = [];
    db.consents = [];
    db.suspensions = [];
    db.testers = [];
  }
  const cutoff = studyOver ? Infinity : now.getTime() - RETENTION_DAYS * DAY;
  const recent = (iso: string) => new Date(iso).getTime() >= cutoff;
  db.reports = db.reports.filter((r) => recent(r.submitted_at));
  const kept = new Set(db.reports.map((r) => r.id));
  db.labels = db.labels.filter((label) => kept.has(label.report_id));
  db.flags = db.flags.filter((flag) => recent(flag.created_at));
  db.official = db.official.filter((o) => recent(o.observed_at));
  db.segments = db.segments.filter((s) => recent(s.observed_at));
  db.deviations = db.deviations.filter((d) => recent(d.observed_at));
  db.traces = db.traces.filter((t) => recent(t.submitted_at));
  db.propagation = db.propagation.filter((m) => recent(m.source_at));
  const stale = now.getTime() - RIDE_SHARING_POLICY.stale_after_mins * 60_000;
  db.shared_rides = db.shared_rides.filter((ride) => new Date(ride.updated_at).getTime() >= stale);
}

/** Both persistence backends implement this; callers never know which one runs. */
export interface Store {
  read<T>(reader: (db: Readonly<Database>) => T): Promise<T>;
  write<T>(writer: (db: Database) => T): Promise<T>;
  storageMode(): Promise<StorageMode>;
  putDocument(collection: DocumentCollection, id: string, body: unknown): Promise<void>;
  getDocument<T>(collection: DocumentCollection, id: string): Promise<T | null>;
  listDocuments<T>(collection: DocumentCollection): Promise<T[]>;
  deleteDocument(collection: DocumentCollection, id: string): Promise<void>;
}

/**
 * Single-process JSON persistence for the prototype. Operations are
 * serialized through one promise chain and each write is atomic
 * (temp file + rename). Uses `KOMYUT_DATA_DIR` (default `./.data`) and
 * falls back to the OS temp directory on read-only hosts, reporting
 * itself as "temporary" so the UI can say reports may reset.
 */
export class JsonStore implements Store {
  private db: Database | null = null;
  private location: { dir: string; mode: StorageMode } | null = null;
  private chain: Promise<unknown> = Promise.resolve();

  private async resolveLocation(): Promise<{ dir: string; mode: StorageMode }> {
    if (this.location) return this.location;
    const candidates: [string, StorageMode][] = [
      [process.env.KOMYUT_DATA_DIR ?? join(process.cwd(), ".data"), "file"],
      [join(tmpdir(), "komyut-ta-bai"), "temporary"],
    ];
    for (const [dir, mode] of candidates) {
      try {
        await mkdir(dir, { recursive: true });
        await access(dir, constants.W_OK);
        this.location = { dir, mode };
        return this.location;
      } catch {
        // Not writable here; try the next location.
      }
    }
    throw new Error("No writable location for the Komyut data store");
  }

  private async load(): Promise<Database> {
    if (this.db) return this.db;
    const { dir } = await this.resolveLocation();
    try {
      const parsed = JSON.parse(await readFile(join(dir, FILE_NAME), "utf8"));
      this.db = { ...emptyDatabase(), ...parsed };
    } catch (error) {
      // A missing file is a fresh start; anything else must not be silently overwritten.
      if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
      this.db = emptyDatabase();
    }
    return this.db!;
  }

  private async persist(db: Database): Promise<void> {
    const { dir } = await this.resolveLocation();
    const target = join(dir, FILE_NAME);
    const temporary = `${target}.${process.pid}.tmp`;
    await writeFile(temporary, JSON.stringify(db));
    await rename(temporary, target);
  }

  private enqueue<T>(task: () => Promise<T>): Promise<T> {
    const run = this.chain.then(task, task);
    this.chain = run.catch(() => undefined);
    return run;
  }

  read<T>(reader: (db: Readonly<Database>) => T): Promise<T> {
    return this.enqueue(async () => reader(await this.load()));
  }

  write<T>(writer: (db: Database) => T): Promise<T> {
    return this.enqueue(async () => {
      const db = await this.load();
      const result = writer(db);
      prune(db, new Date());
      await this.persist(db);
      return result;
    });
  }

  async storageMode(): Promise<StorageMode> {
    return (await this.resolveLocation()).mode;
  }

  /** One file per document; ids are generated by the server, and checked anyway. */
  private async documentPath(collection: DocumentCollection, id: string): Promise<string> {
    if (!/^[A-Za-z0-9-]+$/.test(id)) throw new Error("Invalid document id");
    const dir = join((await this.resolveLocation()).dir, collection);
    await mkdir(dir, { recursive: true });
    return join(dir, `${id}.json`);
  }

  async putDocument(collection: DocumentCollection, id: string, body: unknown): Promise<void> {
    const target = await this.documentPath(collection, id);
    const temporary = `${target}.${process.pid}.tmp`;
    await writeFile(temporary, JSON.stringify(body));
    await rename(temporary, target);
  }

  async getDocument<T>(collection: DocumentCollection, id: string): Promise<T | null> {
    try {
      return JSON.parse(await readFile(await this.documentPath(collection, id), "utf8")) as T;
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === "ENOENT") return null;
      throw error;
    }
  }

  async listDocuments<T>(collection: DocumentCollection): Promise<T[]> {
    const dir = join((await this.resolveLocation()).dir, collection);
    const names = await readdir(dir).catch(() => [] as string[]);
    const files = names.filter((name) => name.endsWith(".json")).sort();
    return Promise.all(files.map(async (name) => JSON.parse(await readFile(join(dir, name), "utf8")) as T));
  }

  async deleteDocument(collection: DocumentCollection, id: string): Promise<void> {
    await rm(await this.documentPath(collection, id), { force: true });
  }
}

/**
 * PostgreSQL when DATABASE_URL is set (hosted deployments such as Vercel,
 * whose disks are read-only or temporary); the JSON file store otherwise.
 * The Postgres module is loaded only when used.
 */
function createStore(): Store {
  const url = process.env.DATABASE_URL;
  if (!url) return new JsonStore();
  const backend = import("@/server/postgres-store").then(({ PostgresStore }) => new PostgresStore(url));
  return {
    read: async (reader) => (await backend).read(reader),
    write: async (writer) => (await backend).write(writer),
    storageMode: async () => "postgres",
    putDocument: async (collection, id, body) => (await backend).putDocument(collection, id, body),
    getDocument: async (collection, id) => (await backend).getDocument(collection, id),
    listDocuments: async (collection) => (await backend).listDocuments(collection),
    deleteDocument: async (collection, id) => (await backend).deleteDocument(collection, id),
  };
}

const holder = globalThis as typeof globalThis & { __komyutStore?: Store };
holder.__komyutStore ??= createStore();

/** Process-wide store (kept on globalThis so dev hot reloads reuse it). */
export const store: Store = holder.__komyutStore;
