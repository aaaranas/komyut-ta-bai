"use client";

import { useState } from "react";
import { Section, useLabData } from "@/components/lab/parts";
import { useConditions } from "@/components/providers/ConditionsProvider";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Segmented } from "@/components/ui/segmented";
import type { ValidationIssue, ValidationReport } from "@/core/transit/validate";
import { api } from "@/lib/api";
import { downloadBlob } from "@/lib/download";
import { MODE_CONFIG } from "@/lib/presentation";
import type { listDatasets, uploadDataset } from "@/server/dataset";

type Datasets = Awaited<ReturnType<typeof listDatasets>>;
type UploadResult = Awaited<ReturnType<typeof uploadDataset>>;

const MAX_LISTED = 50;

function Issues({ title, issues, tone }: { title: string; issues: ValidationIssue[]; tone: string }) {
  if (issues.length === 0) return null;
  return (
    <details open={tone === "text-destructive"} className="mt-3">
      <summary className={`cursor-pointer text-sm font-semibold ${tone}`}>
        {title} ({issues.length})
      </summary>
      <ul className="mt-1 list-disc space-y-1 pl-5 text-sm">
        {issues.slice(0, MAX_LISTED).map((issue, index) => (
          <li key={index}>{issue.message}</li>
        ))}
      </ul>
      {issues.length > MAX_LISTED && <p className="mt-1 text-sm">and {issues.length - MAX_LISTED} more</p>}
    </details>
  );
}

function Report({ report }: { report: ValidationReport }) {
  const { stops, routes, routes_verified, unreachable_pairs } = report.summary;
  return (
    <div>
      <p className="text-sm">
        {stops} stops, {routes} routes ({routes_verified} verified), {unreachable_pairs} unreachable stop pairs.
      </p>
      <Issues title="Errors" issues={report.errors} tone="text-destructive" />
      <Issues title="Warnings" issues={report.warnings} tone="text-warn" />
    </div>
  );
}

/** Import QGIS layers, and choose which snapshot the planner uses. */
export default function DatasetPanel() {
  const { refresh } = useConditions();
  const { data, error, busy, run, reload } = useLabData<Datasets>("/dataset");
  const [stops, setStops] = useState<File | null>(null);
  const [routes, setRoutes] = useState<File | null>(null);
  const [mode, setMode] = useState<"merge" | "replace">("merge");
  const [note, setNote] = useState("");
  const [result, setResult] = useState<UploadResult | null>(null);

  const upload = (dryRun: boolean) =>
    run(async () => {
      const read = async (file: File | null) => (file ? { name: file.name, text: await file.text() } : undefined);
      setResult(null);
      setResult(
        await api.labPost<UploadResult>("dataset", { stops: await read(stops), routes: await read(routes), mode, note, dry_run: dryRun })
      );
      return api.lab<Datasets>("/dataset");
    });
  const change = (id: string, action: string) =>
    run(async () => {
      const next = await api.labPatch<Datasets>("dataset", { id, action });
      await refresh();
      return next;
    });
  const download = (layer: "stops" | "routes") =>
    run(async () => downloadBlob(await api.labDownload(`dataset/export?layer=${layer}`), `komyut-${layer}.geojson`));

  if (!data) return <p className="mt-8 text-sm">{error ?? "Loading…"}</p>;
  const frozen = data.snapshots.some((snapshot) => snapshot.frozen);
  const bundledActive = !data.snapshots.some((snapshot) => snapshot.active);

  return (
    <div>
      {error && <p className="mt-4 text-sm text-destructive">{error}</p>}
      <Section
        title="Dataset in use"
        action={
          <span className="flex gap-2">
            <Button size="sm" variant="outline" disabled={busy} onClick={() => void download("stops")}>
              Download stops
            </Button>
            <Button size="sm" variant="outline" disabled={busy} onClick={() => void download("routes")}>
              Download routes
            </Button>
          </span>
        }
      >
        <p className="text-sm">
          <span className="font-mono">{data.active.version}</span>: {data.active.stops} stops, {data.active.routes} routes.
          {data.active.no_tier > 0 && ` ${data.active.no_tier} routes have no source tier.`}
        </p>
        {data.active.modes.length > 0 && <table className="mt-3 w-full max-w-md text-left text-sm">
          <thead className="text-xs text-muted-foreground">
            <tr>
              <th className="py-1.5">Mode</th>
              <th className="py-1.5">Routes</th>
              <th className="py-1.5">Verified</th>
            </tr>
          </thead>
          <tbody>
            {data.active.modes.map((row) => (
              <tr key={row.mode} className="border-t">
                <td className="py-1.5">{MODE_CONFIG[row.mode].label}</td>
                <td className="py-1.5 tabular-nums">{row.routes}</td>
                <td className="py-1.5 tabular-nums">
                  {row.verified} ({Math.round((row.verified / row.routes) * 100)}%)
                </td>
              </tr>
            ))}
          </tbody>
        </table>}
      </Section>

      <Section title="Import QGIS layers">
        <p className="max-w-prose text-sm text-muted-foreground">
          GeoJSON in WGS 84 (EPSG:4326). Download the current layers above to see the attribute fields. An upload with
          errors is refused; warnings are listed but don&apos;t block it.
        </p>
        <div className="mt-3 grid gap-3 sm:grid-cols-2">
          <label className="text-sm font-medium">
            Stops layer
            <Input type="file" accept=".geojson,.json" className="mt-1 h-auto py-2" onChange={(e) => setStops(e.target.files?.[0] ?? null)} />
          </label>
          <label className="text-sm font-medium">
            Routes layer
            <Input type="file" accept=".geojson,.json" className="mt-1 h-auto py-2" onChange={(e) => setRoutes(e.target.files?.[0] ?? null)} />
          </label>
        </div>
        <Segmented
          label="How to apply"
          value={mode}
          onChange={setMode}
          className="mt-3"
          options={[
            { value: "merge", label: "Update and add" },
            { value: "replace", label: "Replace everything" },
          ]}
        />
        <Input aria-label="Note" placeholder="Note, e.g. southern corridor verified" value={note} onChange={(e) => setNote(e.target.value)} className="mt-3" />
        <div className="mt-3 flex gap-2">
          <Button variant="outline" disabled={busy || (!stops && !routes)} onClick={() => void upload(true)}>
            Check only
          </Button>
          <Button disabled={busy || (!stops && !routes)} onClick={() => void upload(false)}>
            Check and store
          </Button>
        </div>
        {result && (
          <div className="mt-4 rounded-lg border p-4" role="status">
            <p className="text-sm font-semibold">
              {result.stored
                ? "Stored. Activate it below to use it in the app."
                : result.report.errors.length > 0
                  ? "Refused. Fix the errors and upload again."
                  : "No errors. Nothing was stored yet."}
            </p>
            <Report report={result.report} />
          </div>
        )}
      </Section>

      <Section title="Snapshots">
        <ul className="divide-y border-y">
          <li className="flex flex-wrap items-center justify-between gap-2 py-3 text-sm">
            <span>
              <span className="font-semibold">Bundled with the app</span>
              {bundledActive && " (in use)"}
            </span>
            {!bundledActive && (
              <Button size="sm" variant="outline" disabled={busy || frozen} onClick={() => void change("bundled", "activate")}>
                Activate
              </Button>
            )}
          </li>
          {data.snapshots.map((snapshot) => (
            <li key={snapshot.id} className="py-3 text-sm">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span>
                  <span className="font-mono font-semibold">{snapshot.id}</span>
                  {snapshot.active && " (in use)"}
                  {snapshot.frozen && " (frozen for the evaluation)"}
                  <span className="block text-muted-foreground">
                    {new Date(snapshot.uploaded_at).toLocaleString("en-PH")} by {snapshot.uploaded_by}
                    {snapshot.note && `. ${snapshot.note}`}
                  </span>
                </span>
                <span className="flex gap-2">
                  {snapshot.active ? (
                    <Button size="sm" variant="outline" disabled={busy} onClick={() => void change(snapshot.id, snapshot.frozen ? "unfreeze" : "freeze")}>
                      {snapshot.frozen ? "Unfreeze" : "Freeze"}
                    </Button>
                  ) : (
                    <>
                      <Button size="sm" variant="outline" disabled={busy || frozen} onClick={() => void change(snapshot.id, "activate")}>
                        Activate
                      </Button>
                      <Button
                        size="sm"
                        variant="ghost"
                        disabled={busy}
                        onClick={() => {
                          if (window.confirm(`Delete snapshot ${snapshot.id}?`)) void change(snapshot.id, "delete");
                        }}
                      >
                        Delete
                      </Button>
                    </>
                  )}
                </span>
              </div>
              <details className="mt-1">
                <summary className="cursor-pointer text-muted-foreground">Files and validation report</summary>
                <ul className="mt-1">
                  {snapshot.files.map((file) => (
                    <li key={file.sha256} className="break-all font-mono text-xs">
                      {file.name} ({file.bytes} bytes) sha256 {file.sha256}
                    </li>
                  ))}
                </ul>
                <Report report={snapshot.report} />
              </details>
            </li>
          ))}
        </ul>
        <Button size="sm" variant="ghost" className="mt-2" disabled={busy} onClick={() => void reload()}>
          Reload
        </Button>
      </Section>
    </div>
  );
}
