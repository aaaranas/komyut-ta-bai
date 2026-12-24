"use client";

import { Loader2 } from "lucide-react";
import { m } from "motion/react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import { StatusLabel } from "@/components/common/badges";
import RoutePlate from "@/components/common/RoutePlate";
import { useConditions } from "@/components/providers/ConditionsProvider";
import StopCombobox from "@/components/search/StopCombobox";
import { Button } from "@/components/ui/button";
import { Choice } from "@/components/ui/choice";
import { Input } from "@/components/ui/input";
import { CATEGORY_POLICY } from "@/core/sensing/policy";
import { REPORT_CATEGORIES, type ReportCategory, type ReportDetails } from "@/core/sensing/types";
import { getRoute, getStop, routesAt } from "@/core/transit/catalog";
import type { Stop } from "@/core/transit/types";
import { markAnswered } from "@/lib/answered";
import { api, errorMessage, type ContributorSummary, type ReportReceipt } from "@/lib/api";
import { currentLocation } from "@/lib/location";
import { CATEGORY_CONFIG, STATUS_CONFIG, routeTitle } from "@/lib/presentation";
import { cn } from "@/lib/utils";

const DELAY_CHOICES = [10, 20, 30, 45];
const WHEN_CHOICES = [
  { label: "Now", minutes: 0 },
  { label: "15 min ago", minutes: 15 },
  { label: "30 min ago", minutes: 30 },
];

function Step({ number, title, children }: { number: number; title: string; children: React.ReactNode }) {
  return (
    <section className="mt-8">
      <h2 className="text-base font-bold">
        <span className="mr-2 tabular-nums text-muted-foreground">{number}</span>
        {title}
      </h2>
      <div className="mt-3">{children}</div>
    </section>
  );
}

function DetailPicker({
  category,
  details,
  onChange,
}: {
  category: ReportCategory;
  details: ReportDetails;
  onChange: (details: ReportDetails) => void;
}) {
  if (category === "delay") {
    return (
      <div className="flex flex-wrap gap-2">
        {DELAY_CHOICES.map((minutes) => (
          <Choice key={minutes} selected={details.delay_mins === minutes} onClick={() => onChange({ delay_mins: minutes })}>
            {minutes === 45 ? "45 min or more" : `About ${minutes} min`}
          </Choice>
        ))}
      </div>
    );
  }
  const pair =
    category === "flooding"
      ? ([
          ["Vehicles can pass", { flood_level: "passable" }, details.flood_level === "passable"],
          ["Not passable", { flood_level: "impassable" }, details.flood_level === "impassable"],
        ] as const)
      : ([
          ["Slow traffic", { road_status: "slow" }, details.road_status === "slow"],
          ["Road closed", { road_status: "closed" }, details.road_status === "closed"],
        ] as const);
  return (
    <div className="grid grid-cols-2 gap-2">
      {pair.map(([label, value, selected]) => (
        <Choice key={label} selected={selected} onClick={() => onChange(value)} className="justify-center">
          {label}
        </Choice>
      ))}
    </div>
  );
}

function detailsComplete(category: ReportCategory, details: ReportDetails): boolean {
  if (category === "delay") return details.delay_mins !== undefined;
  if (category === "flooding") return details.flood_level !== undefined;
  if (category === "road_disruption") return details.road_status !== undefined;
  return true;
}

export default function ReportFlow() {
  const params = useSearchParams();
  const { refresh } = useConditions();
  const initialCategory = params.get("category");
  const [category, setCategory] = useState<ReportCategory | null>(
    REPORT_CATEGORIES.includes(initialCategory as ReportCategory) ? (initialCategory as ReportCategory) : null
  );
  const [stop, setStop] = useState<Stop | null>(() => getStop(params.get("stop") ?? "") ?? null);
  const [routeId, setRouteId] = useState<string | null>(() => getRoute(params.get("route") ?? "")?.id ?? null);
  const [details, setDetails] = useState<ReportDetails>({});
  const [minutesAgo, setMinutesAgo] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [attachLocation, setAttachLocation] = useState(false);
  const [testRef, setTestRef] = useState("");
  const [account, setAccount] = useState<ContributorSummary | null>(null);
  const [receipt, setReceipt] = useState<ReportReceipt | null>(null);

  useEffect(() => {
    // Shows the pilot field to testers and the notice to suspended accounts.
    void api.me().then(setAccount, () => setAccount(null));
  }, []);

  const servingRoutes = useMemo(() => (stop ? routesAt(stop.id) : []), [stop]);
  const needsRoute = category ? CATEGORY_POLICY[category].requires_route : false;
  const routeOk = !needsRoute || (routeId !== null && servingRoutes.some((route) => route.id === routeId));
  const ready = category !== null && stop !== null && routeOk && detailsComplete(category, details);

  const submit = async () => {
    if (!ready || !category || !stop) return;
    setBusy(true);
    setError(null);
    try {
      const sent = await api.submitReport({
        category,
        stop_id: stop.id,
        route_id: needsRoute ? routeId : null,
        details,
        observed_minutes_ago: minutesAgo,
        location: attachLocation ? await currentLocation() : null,
        test_ref: account?.tester ? testRef : undefined,
      });
      markAnswered(sent.event_id);
      setReceipt(sent);
      void refresh();
    } catch (caught) {
      setError(errorMessage(caught, "Couldn't send the report."));
    } finally {
      setBusy(false);
    }
  };

  const withdraw = async () => {
    if (!receipt) return;
    setBusy(true);
    try {
      setReceipt(await api.withdrawReport(receipt.report.id));
      void refresh();
    } catch (caught) {
      setError(errorMessage(caught, "Couldn't withdraw the report."));
    } finally {
      setBusy(false);
    }
  };

  const startOver = () => {
    setReceipt(null);
    setCategory(null);
    setDetails({});
    setTestRef("");
    setMinutesAgo(0);
    setError(null);
  };

  if (receipt) {
    const status = receipt.event_status;
    return (
      <div className="ticket ticket-in mt-8 p-4">
        <StatusLabel key={status} status={status} className="stamp" />
        <h2 className="mt-3 font-sign text-lg leading-tight">
          {status === "withdrawn" ? "Report withdrawn" : "Salamat, bai. Report sent."}
        </h2>
        <p className="mt-1 max-w-prose text-sm text-muted-foreground">
          {receipt.report.test
            ? "This is a test report. It is kept for the study and never shown to the public."
            : status === "pending"
              ? "Others see it as pending. It changes routes once another person or an official source agrees."
              : STATUS_CONFIG[status].description}
        </p>
        <div className="ticket-tear my-5" aria-hidden="true" />
        <div className="flex flex-wrap gap-2">
          {status !== "withdrawn" && (
            <Button variant="outline" onClick={() => void withdraw()} disabled={busy}>
              Withdraw report
            </Button>
          )}
          <Button variant="outline" onClick={startOver}>
            Report something else
          </Button>
          <Button asChild variant="ghost">
            <Link href="/alerts">See alerts</Link>
          </Button>
        </div>
        {error && <p className="mt-3 text-sm text-destructive">{error}</p>}
      </div>
    );
  }

  if (account?.suspended) {
    return (
      <p className="mt-6 rounded-lg border p-4 text-base">
        This account can&apos;t send reports while the researcher reviews it. You can still plan trips.
      </p>
    );
  }

  return (
    <div>
      {account?.tester && (
        <label className="mt-6 block rounded-lg border-2 border-dashed border-foreground p-4 text-sm">
          <span className="font-semibold">Test mode.</span> Your reports go to the study only and are never public.
          <span className="mt-3 block font-medium">Script reference, e.g. T-001</span>
          <Input value={testRef} maxLength={40} onChange={(event) => setTestRef(event.target.value)} className="mt-1 h-11" />
        </label>
      )}
      <Step number={1} title="What's happening?">
        <div className="grid grid-cols-2 gap-2.5">
          {REPORT_CATEGORIES.map((key) => {
            const config = CATEGORY_CONFIG[key];
            const selected = category === key;
            return (
              <button
                key={key}
                type="button"
                aria-pressed={selected}
                onClick={() => {
                  setCategory(key);
                  setDetails({});
                  setError(null);
                }}
                className={cn(
                  "flex min-h-32 flex-col justify-between gap-3 rounded-lg border-2 bg-card p-3 text-left transition-[background-color,border-color,transform] active:scale-[0.97]",
                  selected ? "border-foreground bg-foreground text-background" : "border-transparent hover:border-input"
                )}
              >
                <m.span
                  className="grid size-12 place-items-center rounded-lg text-white"
                  style={{ backgroundColor: config.hex }}
                  animate={selected ? { rotate: [0, -10, 8, 0], scale: [1, 1.12, 1] } : { rotate: 0, scale: 1 }}
                  transition={{ duration: 0.4 }}
                  aria-hidden="true"
                >
                  <config.Icon className="size-6" />
                </m.span>
                <span>
                  <span className="block text-base font-bold leading-tight">{config.label}</span>
                  <span className={cn("block text-sm", !selected && "text-muted-foreground")}>{config.prompt}</span>
                </span>
              </button>
            );
          })}
        </div>
      </Step>

      {category && (
        <Step number={2} title="Where?">
          <StopCombobox
            label="Nearest stop"
            placeholder="Search, or use your location"
            value={stop}
            onChange={(next) => {
              setStop(next);
              if (next && routeId && !routesAt(next.id).some((route) => route.id === routeId)) setRouteId(null);
            }}
          />
        </Step>
      )}

      {category && stop && needsRoute && (
        <Step number={3} title="Which ride?">
          {servingRoutes.length === 0 ? (
            <p className="text-sm text-muted-foreground">No routes in our data stop here. Pick a nearby stop.</p>
          ) : (
            <ul className="divide-y border-y">
              {servingRoutes.map((route) => {
                const selected = routeId === route.id;
                return (
                  <li key={route.id}>
                    <button
                      type="button"
                      aria-pressed={selected}
                      onClick={() => setRouteId(route.id)}
                      className="flex min-h-14 w-full items-center gap-3 py-2 text-left"
                    >
                      <span
                        className={cn(
                          "grid size-5 shrink-0 place-items-center rounded-full border-2",
                          selected ? "border-foreground" : "border-input"
                        )}
                        aria-hidden="true"
                      >
                        {selected && <span className="size-2.5 rounded-full bg-foreground" />}
                      </span>
                      <RoutePlate route={route} size="sm" />
                      <span className="min-w-0 truncate text-sm">{routeTitle(route)}</span>
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </Step>
      )}

      {category && stop && routeOk && category !== "full_vehicle" && (
        <Step number={needsRoute ? 4 : 3} title={category === "delay" ? "How late?" : "How bad?"}>
          <DetailPicker category={category} details={details} onChange={setDetails} />
        </Step>
      )}

      {ready && (
        <section className="mt-8 border-t pt-6">
          <p className="text-sm font-semibold">When did you see it?</p>
          <div className="mt-2 flex flex-wrap gap-2">
            {WHEN_CHOICES.map((choice) => (
              <Choice key={choice.minutes} selected={minutesAgo === choice.minutes} onClick={() => setMinutesAgo(choice.minutes)}>
                {choice.label}
              </Choice>
            ))}
          </div>

          <label className="mt-5 flex min-h-12 cursor-pointer items-start gap-3 text-sm">
            <input
              type="checkbox"
              className="mt-0.5 size-6 shrink-0 accent-[var(--foreground)]"
              checked={attachLocation}
              onChange={(event) => setAttachLocation(event.target.checked)}
            />
            <span>
              <span className="block text-base font-medium">Attach my location once</span>
              <span className="block text-muted-foreground">
                Optional. Only your distance from the stop is kept, and the coordinates are thrown away.
              </span>
            </span>
          </label>

          <Button size="lg" className="mt-6 w-full" disabled={busy || (account?.tester && !testRef.trim())} onClick={() => void submit()}>
            {busy && <Loader2 className="size-4 animate-spin" />}
            Send report
          </Button>
          {error && (
            <p className="mt-3 text-sm text-destructive" role="alert">
              {error}
            </p>
          )}
        </section>
      )}
    </div>
  );
}
