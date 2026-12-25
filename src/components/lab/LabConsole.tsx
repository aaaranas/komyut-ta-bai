"use client";

import { Loader2, Spline } from "lucide-react";
import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { ConfidenceBar, ReplayTag, StatusLabel } from "@/components/common/badges";
import { useConditions } from "@/components/providers/ConditionsProvider";
import StopCombobox from "@/components/search/StopCombobox";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import type { HazardSourceId, OfficialKind } from "@/core/hazards/types";
import { CATEGORY_POLICY, DEFAULT_PARAMS, EFFECT_ALPHA, POLICY_VERSION } from "@/core/sensing/policy";
import type { EvalSplit, LabelBasis, TruthLabel } from "@/core/sensing/types";
import { getRoute, getStop, routesAt } from "@/core/transit/catalog";
import type { Stop } from "@/core/transit/types";
import { toLocalDateTimeValue } from "@/core/transit/time";
import { SignInButton, SignOutButton } from "@/components/auth/Identity";
import AccountsPanel from "@/components/lab/AccountsPanel";
import DatasetPanel from "@/components/lab/DatasetPanel";
import InterestPanel from "@/components/lab/InterestPanel";
import { Section, select } from "@/components/lab/parts";
import { useIdentity } from "@/components/providers/IdentityProvider";
import { Segmented } from "@/components/ui/segmented";
import { api, ApiError, errorMessage } from "@/lib/api";
import { downloadBlob } from "@/lib/download";
import { CATEGORY_CONFIG } from "@/lib/presentation";
import { STORAGE_KEYS, readString, writeString } from "@/lib/storage";
import type { labOverview } from "@/server/lab";

type Overview = Awaited<ReturnType<typeof labOverview>>;

const pct = (value: number | null) => (value === null ? "—" : `${Math.round(value * 100)}%`);
const pValue = (p: number | null) => (p === null ? "—" : p < 0.001 ? "< 0.001" : p.toFixed(3));
const withCi = (rate: { value: number | null; ci: { lower: number; upper: number } | null }) =>
  rate.value === null ? "—" : `${pct(rate.value)} [${pct(rate.ci!.lower)}–${pct(rate.ci!.upper)}]`;
const mins = (value: number | null) => (value === null ? "—" : `${value.toFixed(1)} min`);
const time = (iso: string | null) =>
  iso ? new Date(iso).toLocaleTimeString("en-PH", { hour: "numeric", minute: "2-digit" }) : "—";

function Metric({ label, value, note }: { label: string; value: string; note?: string }) {
  return (
    <div className="border-t pt-2">
      <p className="text-xs text-muted-foreground">{label}</p>
      <p className="mt-0.5 text-2xl font-bold tabular-nums">{value}</p>
      {note && <p className="text-[0.6875rem] text-muted-foreground">{note}</p>}
    </div>
  );
}

type RuleRow = Overview["metrics"]["rules"][number];

/** Objective 4(c): the confidence rule against the count-only rule, per evaluation set. */
function RuleComparisonTable({ rules }: { rules: RuleRow[] }) {
  const [split, setSplit] = useState<RuleRow["split"]>("dev");
  const row = rules.find((r) => r.split === split)!;
  const lines: [string, (m: RuleRow["confidence"]) => string][] = [
    ["Precision", (m) => withCi(m.precision_rate)],
    ["Recall", (m) => withCi(m.recall_rate)],
    ["False admission rate", (m) => withCi(m.false_admission)],
    ["False rejection rate", (m) => withCi(m.false_rejection)],
    ["Labeled reports", (m) => String(m.labeled)],
  ];
  return (
    <div className="mt-6">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm font-semibold">Confidence rule vs count-only rule (publish once two accounts agree)</p>
        <select aria-label="Evaluation set" className={select} value={split} onChange={(e) => setSplit(e.target.value as RuleRow["split"])}>
          <option value="dev">Development set (tuning)</option>
          <option value="test">Test set (use once)</option>
        </select>
      </div>
      {split === "test" && (
        <p className="mt-1 text-xs text-warn">Held-out test set: look at it once, after parameters are frozen.</p>
      )}
      <div className="mt-2 overflow-x-auto rounded-lg border">
        <table className="w-full min-w-[480px] text-left text-sm">
          <thead className="text-xs text-muted-foreground">
            <tr>
              <th className="px-3 py-2">95% Wilson interval</th>
              <th className="px-3 py-2">Confidence rule</th>
              <th className="px-3 py-2">Count-only rule</th>
            </tr>
          </thead>
          <tbody>
            {lines.map(([label, format]) => (
              <tr key={label} className="border-t">
                <td className="px-3 py-2">{label}</td>
                <td className="px-3 py-2 tabular-nums">{format(row.confidence)}</td>
                <td className="px-3 py-2 tabular-nums">{format(row.count_only)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="mt-2 text-xs text-muted-foreground">
        McNemar on the {row.disagreements} report{row.disagreements === 1 ? "" : "s"} where the rules disagree (confidence
        right / count-only right: {row.mcnemar.b} / {row.mcnemar.c}): p = {pValue(row.mcnemar.p)}
        {row.mcnemar.method !== "none" ? ` (${row.mcnemar.method === "exact" ? "exact binomial" : "χ², continuity-corrected"})` : ""}.
      </p>
    </div>
  );
}

const EXPORTS = {
  rides: "Field rides",
  decisions: "Decisions (both rules)",
  propagation: "Propagation",
  sensitivity: "Sensitivity",
} as const;

/** CSV downloads, fetched with the same credentials as the console. */
function ExportLinks() {
  const [error, setError] = useState<string | null>(null);
  const download = async (kind: keyof typeof EXPORTS) => {
    try {
      downloadBlob(await api.labDownload(`export?kind=${kind}`), `komyut-${kind}-${new Date().toISOString().slice(0, 10)}.csv`);
      setError(null);
    } catch (caught) {
      setError(errorMessage(caught, "Export failed."));
    }
  };
  return (
    <div className="flex flex-wrap items-center gap-2 text-xs">
      <span className="text-muted-foreground">Export CSV:</span>
      {(Object.keys(EXPORTS) as (keyof typeof EXPORTS)[]).map((kind) => (
        <Button key={kind} variant="outline" size="sm" onClick={() => void download(kind)}>
          {EXPORTS[kind]}
        </Button>
      ))}
      {error && <span className="text-destructive">{error}</span>}
    </div>
  );
}

/** How the error rates move when one parameter changes, on the development set. */
function SensitivityTable({ rows }: { rows: Overview["metrics"]["sensitivity"] }) {
  if (rows.every((row) => row.labeled === 0)) return null;
  return (
    <details className="mt-6">
      <summary className="cursor-pointer py-2 text-sm font-semibold">Parameter sensitivity on the development set</summary>
      <div className="overflow-x-auto rounded-lg border">
        <table className="w-full min-w-[480px] text-left text-sm">
          <thead className="text-xs text-muted-foreground">
            <tr>
              <th className="px-3 py-2">Parameter</th>
              <th className="px-3 py-2">Value</th>
              <th className="px-3 py-2">False admission</th>
              <th className="px-3 py-2">False rejection</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <tr key={`${row.parameter}-${row.value}`} className={row.chosen ? "border-t bg-muted font-semibold" : "border-t"}>
                <td className="px-3 py-2">{row.parameter}</td>
                <td className="px-3 py-2 tabular-nums">
                  {row.value}
                  {row.chosen && " (in use)"}
                </td>
                <td className="px-3 py-2 tabular-nums">{pct(row.false_admission)}</td>
                <td className="px-3 py-2 tabular-nums">{pct(row.false_rejection)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </details>
  );
}

function LabelImport({ disabled, onImport }: { disabled: boolean; onImport: (csv: string) => Promise<void> }) {
  const [csv, setCsv] = useState("");
  return (
    <details className="mb-4 rounded-lg border p-4">
      <summary className="cursor-pointer text-sm font-semibold">Label scripted test reports from a CSV</summary>
      <p className="mt-2 text-sm text-muted-foreground">
        One line per report: the reference the tester entered, true or false, and warmup, dev, or test.
      </p>
      <textarea
        aria-label="Labels"
        rows={5}
        value={csv}
        onChange={(event) => setCsv(event.target.value)}
        placeholder={"ref,label,split\nW-001,true,warmup\nT-001,false,test"}
        className="mt-2 w-full rounded-lg border bg-background p-3 font-mono text-sm"
      />
      <Button className="mt-2" disabled={disabled || !csv.trim()} onClick={() => void onImport(csv)}>
        Save labels
      </Button>
    </details>
  );
}

const TABS = [
  { value: "evaluation", label: "Evaluation" },
  { value: "dataset", label: "Dataset" },
  { value: "accounts", label: "Accounts" },
  { value: "interest", label: "Sign-ups" },
] as const;
type Tab = (typeof TABS)[number]["value"];

export default function LabConsole() {
  const { refresh: refreshConditions } = useConditions();
  const [data, setData] = useState<Overview | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [tab, setTab] = useState<Tab>("evaluation");
  const [needsKey, setNeedsKey] = useState(false);
  const [denied, setDenied] = useState<string | null>(null);
  const { identity } = useIdentity();
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    try {
      setData(await api.lab<Overview>());
      setError(null);
      setNeedsKey(false);
      setDenied(null);
    } catch (caught) {
      if (caught instanceof ApiError && caught.status === 401) setNeedsKey(true);
      if (caught instanceof ApiError && caught.status === 403) setDenied(caught.message);
      setError(errorMessage(caught, "Could not load the lab."));
    }
  }, []);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void load();
  }, [load]);

  const run = async (task: () => Promise<unknown>) => {
    setBusy(true);
    try {
      await task();
      await Promise.all([load(), refreshConditions()]);
    } catch (caught) {
      setError(errorMessage(caught, "Action failed."));
    } finally {
      setBusy(false);
    }
  };

  if (identity?.mode === "google" && (needsKey || denied)) {
    return (
      <div className="mt-6 max-w-prose space-y-3 text-sm">
        <p className="font-semibold">{denied ?? "Sign in with a researcher account to use the lab."}</p>
        <p className="text-muted-foreground">
          Access is limited to the emails listed in <code>KOMYUT_RESEARCHER_EMAILS</code>.
        </p>
        {denied ? <SignOutButton redirectTo="/lab" /> : <SignInButton />}
      </div>
    );
  }
  if (needsKey) return <LabKeyForm onSaved={() => void load()} />;
  if (!data) {
    return (
      <p className="mt-8 flex items-center gap-2 text-sm text-muted-foreground">
        {error ?? (
          <>
            <Loader2 className="size-4 animate-spin" /> Loading…
          </>
        )}
      </p>
    );
  }

  return (
    <div>
      <p className="mt-4 max-w-prose rounded-lg bg-warn-soft px-3 py-2.5 text-sm">
        {identity?.mode === "google"
          ? "Signed in as a researcher (KOMYUT_RESEARCHER_EMAILS). "
          : "Dev mode: Google sign-in isn't configured, so the lab is gated only by KOMYUT_LAB_KEY when it is set. "}
        Storage: {data.storage}.
      </p>
      {error && <p className="mt-3 text-sm text-destructive">{error}</p>}

      {notice && (
        <p className="mt-3 text-sm" role="status">
          {notice}
        </p>
      )}

      <div className="mt-5">
        <Button asChild size="lg">
          <Link href="/lab/routes">
            <Spline /> Make and edit routes
          </Link>
        </Button>
      </div>

      <div className="scrollbar-thin -mx-4 mt-6 overflow-x-auto px-4">
        <Segmented label="Console section" value={tab} onChange={setTab} options={[...TABS]} />
      </div>
      {tab === "dataset" && <DatasetPanel />}
      {tab === "accounts" && <AccountsPanel />}
      {tab === "interest" && <InterestPanel />}
      {tab === "evaluation" && (
        <Evaluation
          data={data}
          busy={busy}
          run={run}
          reload={() => void load()}
          onImportLabels={(csv) =>
            run(async () => {
              const { labeled, missing } = await api.labPost<{ labeled: number; missing: string[] }>("labels/import", { csv });
              setNotice(`Labeled ${labeled} reports.${missing.length > 0 ? ` No report found for ${missing.join(", ")}.` : ""}`);
            })
          }
        />
      )}
    </div>
  );
}

function Evaluation({
  data,
  busy,
  run,
  reload,
  onImportLabels,
}: {
  data: Overview;
  busy: boolean;
  run: (task: () => Promise<unknown>) => Promise<void>;
  reload: () => void;
  onImportLabels: (csv: string) => Promise<void>;
}) {
  const { verification, propagation, accuracy, warmup, sensitivity } = data.metrics;
  return (
    <div>
      <Section title="Objective 4 metrics" action={<ExportLinks />}>
        <div className="grid grid-cols-2 gap-x-6 gap-y-4 sm:grid-cols-4">
          <Metric label="Verification precision" value={pct(verification.precision)} note={`${verification.labeled} labeled reports (all sets)`} />
          <Metric label="Verification recall" value={pct(verification.recall)} note={`${verification.false_positive} false admissions, ${verification.false_negative} false rejections`} />
          <Metric
            label="Propagation (median)"
            value={mins(propagation.median_mins)}
            note={`p90 ${mins(propagation.p90_mins)} over ${propagation.events} live events, source → first route response`}
          />
          <Metric label="Field rides" value={String(accuracy.find((a) => a.condition === "all")?.rides ?? 0)} note="Errors by condition below" />
        </div>

        <RuleComparisonTable rules={data.metrics.rules} />
        {warmup.length > 0 && (
          <p className="mt-3 max-w-prose text-sm text-muted-foreground">
            Warm-up reputations held during the test:{" "}
            {warmup.map((tester) => `${tester.nickname} ${tester.score.toFixed(2)}`).join(", ")}.
          </p>
        )}
        <SensitivityTable rows={sensitivity} />

        <div className="mt-3 overflow-x-auto rounded-lg border">
          <table className="w-full min-w-[560px] text-left text-sm">
            <thead className="text-xs text-muted-foreground">
              <tr>
                <th className="px-3 py-2">Condition</th>
                <th className="px-3 py-2">Rides</th>
                <th className="px-3 py-2">Baseline MAE</th>
                <th className="px-3 py-2">Enriched MAE</th>
                <th className="px-3 py-2">Baseline MAPE</th>
                <th className="px-3 py-2">Enriched MAPE</th>
                <th className="px-3 py-2">Median gain</th>
                <th className="px-3 py-2">Segments replaced</th>
                <th className="px-3 py-2">Wilcoxon p</th>
              </tr>
            </thead>
            <tbody>
              {accuracy.map((row) => (
                <tr key={row.condition} className="border-t">
                  <td className="px-3 py-2 capitalize">{row.condition}</td>
                  <td className="px-3 py-2 tabular-nums">{row.rides}</td>
                  <td className="px-3 py-2 tabular-nums">{mins(row.baseline_mae)}</td>
                  <td className="px-3 py-2 tabular-nums">{mins(row.enriched_mae)}</td>
                  <td className="px-3 py-2 tabular-nums">{pct(row.baseline_mape)}</td>
                  <td className="px-3 py-2 tabular-nums">{pct(row.enriched_mape)}</td>
                  <td className="px-3 py-2 tabular-nums">{mins(row.median_difference)}</td>
                  <td className="px-3 py-2 tabular-nums">{pct(row.replaced_share)}</td>
                  <td className="px-3 py-2 tabular-nums" title={`${row.wilcoxon.method}, n = ${row.wilcoxon.n}`}>
                    {pValue(row.wilcoxon.p)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="mt-2 text-xs text-muted-foreground">
          Wilcoxon signed-rank on paired absolute errors (baseline vs enriched) for the same departures. Median gain is baseline error minus enriched error.
        </p>
      </Section>

      <Section
        title="Controlled replay scenarios"
        action={
          <span className="flex gap-2">
            <Button variant="outline" size="sm" disabled={busy || !data.replays_allowed} onClick={() => void run(() => api.labPost("scenarios/all", {}))}>
              Load all
            </Button>
            <Button variant="outline" size="sm" disabled={busy} onClick={() => void run(() => api.labDelete("scenarios"))}>
              Clear replay data
            </Button>
          </span>
        }
      >
        <p className="mb-4 max-w-prose text-sm text-muted-foreground">
          Replays appear in the app for everyone, marked Replay.
          {!data.replays_allowed && " They are off on this deployment; set KOMYUT_DEMO=on to allow them."}
        </p>
        <ul className="grid gap-x-8 gap-y-5 md:grid-cols-2">
          {data.scenarios.map((scenario) => (
            <li key={scenario.id} className="border-t pt-3">
              <p className="text-sm font-semibold">{scenario.title}</p>
              <p className="mt-1 text-xs text-muted-foreground">{scenario.description}</p>
              <p className="mt-1 text-xs text-foreground"><strong>Expected:</strong> {scenario.expected}</p>
              <Button
                size="sm"
                className="mt-2"
                disabled={busy || !data.replays_allowed || scenario.needs_route_at !== null}
                onClick={() => void run(() => api.labPost("scenarios", { scenario_id: scenario.id }))}
              >
                Load
              </Button>
              {scenario.needs_route_at && (
                <p className="mt-1 text-xs text-muted-foreground">Needs a route that stops at {scenario.needs_route_at}.</p>
              )}
            </li>
          ))}
        </ul>
      </Section>

      <Section title={`Events (${data.events.length})`}>
        <div className="overflow-x-auto border-y">
          <table className="w-full min-w-[720px] text-left text-sm">
            <thead className="text-xs text-muted-foreground">
              <tr>
                <th className="px-3 py-2">Event</th>
                <th className="px-3 py-2">Status</th>
                <th className="px-3 py-2">Confidence</th>
                <th className="px-3 py-2">Sources</th>
                <th className="px-3 py-2">First report</th>
                <th className="px-3 py-2">Published</th>
              </tr>
            </thead>
            <tbody>
              {data.events.map((event) => (
                <tr key={event.id} className="border-t align-top">
                  <td className="px-3 py-2">
                    <span className="font-medium">{CATEGORY_CONFIG[event.category].label}</span>
                    {event.blocking && <span className="ml-1 text-xs font-semibold text-destructive">blocking</span>}
                    {event.replay && <ReplayTag className="ml-1" />}
                    <p className="text-xs text-muted-foreground">
                      {getStop(event.stop_id)?.name}
                      {event.route_id ? `, ${getRoute(event.route_id)?.name}` : ""}
                    </p>
                  </td>
                  <td className="px-3 py-2"><StatusLabel status={event.status} /></td>
                  <td className="px-3 py-2"><ConfidenceBar value={event.confidence} /></td>
                  <td className="px-3 py-2 text-xs tabular-nums">
                    {event.independent_sources} indep. ({event.official_sources} official, {event.confirmations} confirm.)
                  </td>
                  <td className="px-3 py-2 text-xs tabular-nums">{time(event.first_submitted_at)}</td>
                  <td className="px-3 py-2 text-xs tabular-nums">{time(event.published_at)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Section>

      <Section
        title={`Reports & ground-truth labels (${data.reports.length})`}
        action={
          <Button variant="ghost" size="sm" onClick={reload}>
            Reload
          </Button>
        }
      >
        <LabelImport disabled={busy} onImport={onImportLabels} />
        <div className="overflow-x-auto border-y">
          <table className="w-full min-w-[820px] text-left text-sm">
            <thead className="text-xs text-muted-foreground">
              <tr>
                <th className="px-3 py-2">Report</th>
                <th className="px-3 py-2">Contributor</th>
                <th className="px-3 py-2">Submitted</th>
                <th className="px-3 py-2">Event</th>
                <th className="px-3 py-2">Label</th>
              </tr>
            </thead>
            <tbody>
              {data.reports.map((report) => (
                <tr key={report.id} className="border-t align-top">
                  <td className="px-3 py-2">
                    <span className="font-medium">{CATEGORY_CONFIG[report.category].label}</span>{" "}
                    <span className="text-xs text-muted-foreground">({report.kind})</span>
                    {report.replay && <ReplayTag className="ml-1" />}
                    {report.test && <span className="ml-1 text-xs font-semibold">Test {report.test.ref ?? "(no reference)"}</span>}
                    <p className="text-xs text-muted-foreground">
                      {getStop(report.stop_id)?.name}
                      {report.distance_to_stop_m !== null ? `, ${report.distance_to_stop_m} m away` : ", no location"}
                    </p>
                  </td>
                  <td className="px-3 py-2 text-xs">
                    <span className="font-mono">{report.contributor.slice(0, 10)}…</span>
                    <p className="text-muted-foreground">reputation {report.credibility.toFixed(2)}</p>
                  </td>
                  <td className="px-3 py-2 text-xs tabular-nums">{time(report.submitted_at)}</td>
                  <td className="px-3 py-2"><StatusLabel status={report.event_status} /></td>
                  <td className="px-3 py-2">
                    <LabelControl
                      current={report.label?.label ?? null}
                      basis={report.label?.basis ?? "field_observation"}
                      split={report.label ? (report.label.split ?? "dev") : null}
                      disabled={busy}
                      onSave={(label, basis, split) =>
                        void run(() => api.labPost("labels", { report_id: report.id, label, basis, split }))
                      }
                    />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Section>

      <div className="grid gap-6 lg:grid-cols-2">
        <ValidationForm disabled={busy} onSubmit={(body) => run(() => api.labPost("validations", body))} />
        <OfficialForm disabled={busy} onSubmit={(body) => run(() => api.labPost("official", body))} />
      </div>

      <Section title={`Policy ${POLICY_VERSION} (design inputs under evaluation)`}>
        <div className="overflow-x-auto border-y">
          <table className="w-full min-w-[560px] text-left text-sm">
            <thead className="text-xs text-muted-foreground">
              <tr>
                <th className="px-3 py-2">Category</th>
                <th className="px-3 py-2">Match window</th>
                <th className="px-3 py-2">Decay constant τ</th>
                <th className="px-3 py-2">Conflict window</th>
                <th className="px-3 py-2">Needs clearance when blocking</th>
              </tr>
            </thead>
            <tbody>
              {Object.entries(CATEGORY_POLICY).map(([key, policy]) => (
                <tr key={key} className="border-t">
                  <td className="px-3 py-2">{policy.label}</td>
                  <td className="px-3 py-2 tabular-nums">{policy.match_window_mins} min</td>
                  <td className="px-3 py-2 tabular-nums">{policy.tau_mins} min</td>
                  <td className="px-3 py-2 tabular-nums">{policy.conflict_window_mins} min</td>
                  <td className="px-3 py-2">{policy.clearance_required ? "Yes" : "No"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="mt-2 text-xs text-muted-foreground">
          Provisional until the development set. Publish (θ_pub) ≥ {DEFAULT_PARAMS.publish}, expire (θ_exp) below{" "}
          {DEFAULT_PARAMS.expire}, close a road (θ_block) ≥ {DEFAULT_PARAMS.block}, conflict margin δ ={" "}
          {DEFAULT_PARAMS.margin}, forgetting λ = {DEFAULT_PARAMS.forgetting}, official reputation R_off ={" "}
          {DEFAULT_PARAMS.official_reputation}. Edge weights: w = w₀ · (1 + α·C) with α = {EFFECT_ALPHA.flooding.passable}/
          {EFFECT_ALPHA.flooding.impassable} for passable/impassable flooding and {EFFECT_ALPHA.road_disruption.slow}/
          {EFFECT_ALPHA.road_disruption.closed} for slow/closed roads; delays add C × the reported minutes.
        </p>
      </Section>
    </div>
  );
}

function LabelControl({
  current,
  basis,
  split,
  disabled,
  onSave,
}: {
  current: TruthLabel | null;
  basis: LabelBasis;
  /** Fixed once a report is labeled: a report can't move between sets. */
  split: EvalSplit | null;
  disabled: boolean;
  onSave: (label: TruthLabel, basis: LabelBasis, split: EvalSplit) => void;
}) {
  const [chosenBasis, setChosenBasis] = useState<LabelBasis>(basis);
  const [chosenSplit, setChosenSplit] = useState<EvalSplit>(split ?? "dev");
  return (
    <div className="flex flex-wrap items-center gap-1">
      {(["true", "false", "unknown"] as const).map((label) => (
        <button
          key={label}
          type="button"
          disabled={disabled}
          onClick={() => onSave(label, chosenBasis, chosenSplit)}
          className={`min-h-8 rounded-md border px-2 text-xs font-medium ${
            current === label ? "border-foreground bg-foreground text-background" : "hover:bg-accent"
          }`}
        >
          {label}
        </button>
      ))}
      <select
        aria-label="Label basis"
        className={`${select} h-8 text-xs`}
        value={chosenBasis}
        onChange={(event) => setChosenBasis(event.target.value as LabelBasis)}
      >
        <option value="field_observation">field observation</option>
        <option value="official_record">official record</option>
        <option value="controlled_scenario">controlled scenario</option>
      </select>
      <select
        aria-label="Evaluation set"
        className={`${select} h-8 text-xs`}
        value={chosenSplit}
        disabled={split !== null}
        title={split !== null ? "Labeled reports stay in their set." : "Development labels tune parameters; test labels are held out."}
        onChange={(event) => setChosenSplit(event.target.value as EvalSplit)}
      >
        <option value="warmup">warm-up</option>
        <option value="dev">dev set</option>
        <option value="test">test set</option>
      </select>
    </div>
  );
}

function ValidationForm({ disabled, onSubmit }: { disabled: boolean; onSubmit: (body: unknown) => Promise<void> }) {
  const [origin, setOrigin] = useState<Stop | null>(null);
  const [destination, setDestination] = useState<Stop | null>(null);
  const [departAt, setDepartAt] = useState(() => toLocalDateTimeValue(new Date()));
  const [routeId, setRouteId] = useState("");
  const [observed, setObserved] = useState("");
  const [condition, setCondition] = useState<"baseline" | "disruption">("baseline");
  const corridors =
    origin && destination
      ? routesAt(origin.id).filter((route) => route.stop_ids.includes(destination.id) && route.provenance.status === "verified")
      : [];
  return (
    <Section title="Record a field validation ride">
      <form
        className="space-y-3"
        onSubmit={(event) => {
          event.preventDefault();
          if (!origin || !destination) return;
          void onSubmit({
            origin_id: origin.id,
            destination_id: destination.id,
            depart_at: departAt,
            observed_mins: Number(observed),
            condition,
            route_id: corridors.some((route) => route.id === routeId) ? routeId : undefined,
          }).then(() => setObserved(""));
        }}
      >
        <StopCombobox label="Boarded at" placeholder="Origin stop" value={origin} onChange={setOrigin} />
        <StopCombobox label="Arrived at" placeholder="Destination stop" value={destination} onChange={setDestination} />
        <label className="block text-sm">
          Route ridden (verified routes only)
          <select className={`${select} mt-1 w-full`} value={routeId} onChange={(e) => setRouteId(e.target.value)}>
            <option value="">Any verified route</option>
            {corridors.map((route) => (
              <option key={route.id} value={route.id}>
                {route.name}
              </option>
            ))}
          </select>
        </label>
        <div className="grid grid-cols-2 gap-2">
          <label className="text-sm">
            Departed (Cebu time)
            <Input type="datetime-local" value={departAt} onChange={(e) => setDepartAt(e.target.value)} className="mt-1" />
          </label>
          <label className="text-sm">
            Observed minutes
            <Input type="number" min={1} value={observed} onChange={(e) => setObserved(e.target.value)} className="mt-1" />
          </label>
        </div>
        <label className="block text-sm">
          Condition
          <select className={`${select} mt-1 w-full`} value={condition} onChange={(e) => setCondition(e.target.value as typeof condition)}>
            <option value="baseline">Baseline (normal conditions)</option>
            <option value="disruption">Disruption</option>
          </select>
        </label>
        <Button type="submit" disabled={disabled || !origin || !destination || !(Number(observed) > 0)}>
          Save ride and compute estimates
        </Button>
      </form>
    </Section>
  );
}

function OfficialForm({ disabled, onSubmit }: { disabled: boolean; onSubmit: (body: unknown) => Promise<void> }) {
  const [stop, setStop] = useState<Stop | null>(null);
  const [source, setSource] = useState<HazardSourceId>("dost_asti");
  const [kind, setKind] = useState<OfficialKind>("sensor_reading");
  const [title, setTitle] = useState("");
  const [value, setValue] = useState("");
  const [threshold, setThreshold] = useState("");
  return (
    <Section title="Enter an official record manually">
      <form
        className="space-y-3"
        onSubmit={(event) => {
          event.preventDefault();
          if (!stop) return;
          void onSubmit({
            source,
            kind,
            stop_id: stop.id,
            title,
            radius_km: 1,
            validity_mins: 60,
            reading_value: value,
            reading_threshold: threshold,
          }).then(() => setTitle(""));
        }}
      >
        <p className="text-xs text-muted-foreground">
          Always labeled “official (manual)”, never “live”. Only sensor readings at or above threshold count as
          flooding evidence.
        </p>
        <div className="grid grid-cols-2 gap-2">
          <select className={select} value={source} onChange={(e) => setSource(e.target.value as HazardSourceId)} aria-label="Source">
            <option value="pagasa">PAGASA</option>
            <option value="dost_asti">DOST-ASTI</option>
            <option value="phivolcs">PHIVOLCS</option>
          </select>
          <select className={select} value={kind} onChange={(e) => setKind(e.target.value as OfficialKind)} aria-label="Kind">
            <option value="sensor_reading">Sensor reading</option>
            <option value="advisory">Advisory</option>
            <option value="hazard_context">Hazard context</option>
          </select>
        </div>
        <StopCombobox label="Nearest stop" placeholder="Area center" value={stop} onChange={setStop} />
        <Input placeholder="Title, e.g. Water level above alert" value={title} onChange={(e) => setTitle(e.target.value)} />
        {kind === "sensor_reading" && (
          <div className="grid grid-cols-2 gap-2">
            <Input type="number" step="0.1" placeholder="Water level (m)" value={value} onChange={(e) => setValue(e.target.value)} />
            <Input type="number" step="0.1" placeholder="Alert threshold (m)" value={threshold} onChange={(e) => setThreshold(e.target.value)} />
          </div>
        )}
        <Button type="submit" disabled={disabled || !stop}>
          Save record
        </Button>
      </form>
    </Section>
  );
}

function LabKeyForm({ onSaved }: { onSaved: () => void }) {
  const [key, setKey] = useState(() => readString(STORAGE_KEYS.labKey) ?? "");
  return (
    <form
      className="mt-6 max-w-sm space-y-3"
      onSubmit={(event) => {
        event.preventDefault();
        writeString(STORAGE_KEYS.labKey, key || null);
        onSaved();
      }}
    >
      <p className="flex items-center gap-2 text-sm font-semibold">
        This deployment requires a lab key
      </p>
      <Input type="password" value={key} onChange={(e) => setKey(e.target.value)} placeholder="KOMYUT_LAB_KEY" />
      <Button type="submit">Unlock</Button>
    </form>
  );
}
