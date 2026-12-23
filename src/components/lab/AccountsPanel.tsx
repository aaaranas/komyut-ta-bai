"use client";

import { useState } from "react";
import { Section, select, useLabData } from "@/components/lab/parts";
import { Button } from "@/components/ui/button";
import { getRoute, getStop } from "@/core/transit/catalog";
import { api } from "@/lib/api";
import type { moderationOverview } from "@/server/moderation";

type Overview = Awaited<ReturnType<typeof moderationOverview>>;

/** Flagged accounts, pilot testers, routes to re-check, and who did what. */
export default function AccountsPanel() {
  const { data, error, busy, run } = useLabData<Overview>("/accounts");
  const [tester, setTester] = useState("");
  const [role, setRole] = useState<"tester_reliable" | "tester_unreliable">("tester_reliable");
  if (!data) return <p className="mt-8 text-sm">{error ?? "Loading…"}</p>;
  const act = (contributor: string, action: string) => run(() => api.labPost<Overview>("accounts", { contributor, action }));
  const none = (text: string) => <p className="text-sm text-muted-foreground">{text}</p>;

  return (
    <div>
      {error && <p className="mt-4 text-sm text-destructive">{error}</p>}
      <Section title={`To review (${data.queue.length})`}>
        {data.queue.length === 0
          ? none("No flagged accounts.")
          : data.queue.map((item) => (
              <div key={item.contributor} className="flex flex-wrap items-center justify-between gap-3 border-t py-3 text-sm">
                <span>
                  <span className="font-semibold">{item.nickname}</span>
                  <span className="block text-muted-foreground">
                    {item.flags.false} flagged false, {item.flags.harmful} flagged harmful, {item.burst} similar reports in one burst
                  </span>
                </span>
                <span className="flex gap-2">
                  {!item.suspended && (
                    <Button size="sm" variant="destructive" disabled={busy} onClick={() => void act(item.contributor, "suspend")}>
                      Suspend
                    </Button>
                  )}
                  <Button size="sm" variant="outline" disabled={busy} onClick={() => void act(item.contributor, "dismiss")}>
                    Dismiss flags
                  </Button>
                </span>
              </div>
            ))}
      </Section>

      <Section title={`Suspended (${data.suspensions.length})`}>
        {data.suspensions.length === 0
          ? none("Nobody is suspended.")
          : data.suspensions.map((item) => (
              <div key={item.contributor} className="flex items-center justify-between gap-3 border-t py-3 text-sm">
                <span>
                  <span className="font-semibold">{item.nickname}</span>
                  <span className="block text-muted-foreground">{item.reason}</span>
                </span>
                <Button size="sm" variant="outline" disabled={busy} onClick={() => void act(item.contributor, "restore")}>
                  Restore
                </Button>
              </div>
            ))}
      </Section>

      <Section title={`Pilot testers (${data.testers.length})`}>
        <p className="mb-3 max-w-prose text-sm text-muted-foreground">
          Reports from these accounts are test reports: never public, and scored apart. An account appears here after its first
          sign-in or contribution.
        </p>
        <form
          className="flex flex-wrap gap-2"
          onSubmit={(event) => {
            event.preventDefault();
            void act(tester, role);
            setTester("");
          }}
        >
          <select aria-label="Account" className={select} value={tester} onChange={(e) => setTester(e.target.value)}>
            <option value="">Choose an account</option>
            {data.contributors
              .filter((c) => !data.testers.some((t) => t.contributor === c.contributor))
              .map((c) => (
                <option key={c.contributor} value={c.contributor}>
                  {c.nickname}
                </option>
              ))}
          </select>
          <select aria-label="Script" className={select} value={role} onChange={(e) => setRole(e.target.value as typeof role)}>
            <option value="tester_reliable">Scripted reliable</option>
            <option value="tester_unreliable">Scripted unreliable</option>
          </select>
          <Button type="submit" disabled={busy || !tester}>
            Add tester
          </Button>
        </form>
        {data.testers.map((item) => (
          <div key={item.contributor} className="mt-2 flex items-center justify-between gap-3 border-t py-2 text-sm">
            <span>
              <span className="font-semibold">{item.nickname}</span>, {item.role}
            </span>
            <Button size="sm" variant="ghost" disabled={busy} onClick={() => void act(item.contributor, "tester_remove")}>
              Remove
            </Button>
          </div>
        ))}
      </Section>

      <Section title={`Routes to re-check (${data.routes.length})`}>
        {data.routes.length === 0
          ? none("No route has enough rides leaving its mapped line.")
          : data.routes.map((route) => (
              <p key={route.route_id} className="border-t py-3 text-sm">
                <span className="font-semibold">{getRoute(route.route_id)?.name ?? route.route_id}</span>: {route.rides} rides by{" "}
                {route.contributors} people left the line by up to {route.max_distance_m} m, near{" "}
                {route.near_stop_ids.map((id) => getStop(id)?.name ?? id).join(", ")}. Re-check it in QGIS and in the field.
              </p>
            ))}
      </Section>

      <Section title="Researcher actions">
        <ul className="divide-y border-y text-sm">
          {data.audit.map((entry) => (
            <li key={entry.id} className="py-2">
              <span className="text-muted-foreground">{new Date(entry.at).toLocaleString("en-PH")}</span>{" "}
              <span className="font-semibold">{entry.actor}</span> {entry.action} <span className="break-all">{entry.detail}</span>
            </li>
          ))}
        </ul>
        {data.audit.length === 0 && none("Nothing yet.")}
      </Section>
    </div>
  );
}
