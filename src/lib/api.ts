import type { ConsentState } from "@/core/sensing/consent";
import type { DerivedSegment, TraceQuality } from "@/core/sensing/traces";
import type { EventStatus, Report, ReportCategory, ReportDetails, ReportKind, Reputation } from "@/core/sensing/types";
import type { ConditionsSnapshot } from "@/core/snapshot";
import type { DatasetPayload } from "@/core/transit/catalog";
import { readConsent } from "@/lib/consent";
import { STORAGE_KEYS, readString, writeString } from "@/lib/storage";

const DEVICE_HEADER = "x-komyut-device";
const LAB_KEY_HEADER = "x-komyut-lab-key";
const TIMEOUT_MS = 20_000;

/**
 * Random identifier for this device. It never leaves the device in the
 * clear for storage: the server keeps only a salted hash (a pseudonym).
 */
export function deviceId(): string {
  let id = readString(STORAGE_KEYS.device);
  if (!id) {
    id = crypto.randomUUID();
    writeString(STORAGE_KEYS.device, id);
  }
  return id;
}

/** Starts a fresh pseudonym; past reports stay tied to the old one. */
export function resetDeviceId(): void {
  writeString(STORAGE_KEYS.device, crypto.randomUUID());
}

export class ApiError extends Error {
  constructor(
    readonly status: number,
    message: string
  ) {
    super(message);
  }
}

export const errorMessage = (caught: unknown, fallback: string) => (caught instanceof Error ? caught.message : fallback);

async function send(path: string, init: RequestInit = {}): Promise<Response> {
  const headers = new Headers(init.headers);
  headers.set(DEVICE_HEADER, deviceId());
  const labKey = readString(STORAGE_KEYS.labKey);
  if (labKey && path.startsWith("/api/lab")) headers.set(LAB_KEY_HEADER, labKey);
  if (init.body) headers.set("content-type", "application/json");
  let response: Response;
  try {
    response = await fetch(path, { ...init, headers, cache: "no-store", signal: AbortSignal.timeout(TIMEOUT_MS) });
  } catch {
    throw new ApiError(0, "No connection. Check your mobile data and try again.");
  }
  if (!response.ok) {
    const body = await response.json().catch(() => ({}));
    throw new ApiError(response.status, body.error ?? `Request failed (${response.status}).`);
  }
  return response;
}

const request = async <T>(path: string, init?: RequestInit): Promise<T> => (await send(path, init)).json();
const withBody = (method: string, body: unknown): RequestInit => ({ method, body: JSON.stringify(body) });

export interface ReportInput {
  category: ReportCategory;
  kind?: ReportKind;
  stop_id: string;
  route_id?: string | null;
  details?: ReportDetails;
  observed_minutes_ago?: number;
  location?: { lat: number; lng: number; accuracy_m: number } | null;
  /** Reference number of a scripted report, for closed-pilot testers. */
  test_ref?: string;
}

export interface ReportReceipt {
  report: Report;
  event_status: EventStatus | "withdrawn";
  event_id: string | null;
  confidence: number | null;
}

export interface Identity {
  mode: "google" | "dev";
  signed_in: boolean;
  nickname: string | null;
  researcher: boolean;
}

export interface ContributorSummary {
  contributor: string;
  nickname: string | null;
  suspended: boolean;
  tester: boolean;
  reputation: Reputation;
  reports: ReportReceipt[];
  ride_segments: number;
}

export interface TraceInput {
  route_id: string;
  segments: DerivedSegment[];
  quality: TraceQuality;
  deviation?: { near_stop_id: string; max_distance_m: number } | null;
}

export const api = {
  conditions: () => request<ConditionsSnapshot>("/api/conditions"),
  dataset: (have: string) =>
    request<{ version: string; dataset: DatasetPayload | null }>(`/api/dataset?have=${encodeURIComponent(have)}`),
  submitReport: (input: ReportInput) =>
    request<ReportReceipt>("/api/reports", withBody("POST", { ...input, consent: readConsent() })),
  withdrawReport: (id: string) => request<ReportReceipt>(`/api/reports/${encodeURIComponent(id)}`, { method: "DELETE" }),
  flagEvent: (id: string, reason: "false" | "harmful") =>
    request<{ flagged: boolean }>(`/api/events/${encodeURIComponent(id)}/flag`, withBody("POST", { reason })),
  identity: () => request<Identity>("/api/me/identity"),
  me: () => request<ContributorSummary>("/api/me"),
  exportMe: async () => (await send("/api/me/export")).blob(),
  eraseMe: () =>
    request<{ erased_reports: number; erased_segments: number; account_deleted: boolean }>("/api/me", { method: "DELETE" }),
  saveConsent: (consent: ConsentState) => request<unknown>("/api/me/consent", withBody("PUT", consent)),
  submitTrace: (input: TraceInput) =>
    request<{ trace_id: string; accepted: number; rejected: string[] }>(
      "/api/traces",
      withBody("POST", { ...input, consent: readConsent() })
    ),
  shareRide: (route_id: string, stop_id: string) =>
    request<unknown>("/api/rides", withBody("POST", { route_id, stop_id, consent: readConsent() })),
  stopSharing: () => request<unknown>("/api/rides", { method: "DELETE" }),
  submitInterest: (body: unknown) => request<{ received: boolean }>("/api/interest", withBody("POST", body)),
  lab: <T>(path = "") => request<T>(`/api/lab${path}`),
  labPost: <T>(path: string, body: unknown) => request<T>(`/api/lab/${path}`, withBody("POST", body)),
  labPatch: <T>(path: string, body: unknown) => request<T>(`/api/lab/${path}`, withBody("PATCH", body)),
  labDelete: <T>(path: string) => request<T>(`/api/lab/${path}`, { method: "DELETE" }),
  labDownload: async (path: string) => (await send(`/api/lab/${path}`)).blob(),
};
