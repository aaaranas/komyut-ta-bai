"use client";

import { Section, useLabData } from "@/components/lab/parts";
import { Button } from "@/components/ui/button";
import { api } from "@/lib/api";
import { MODE_CONFIG } from "@/lib/presentation";
import type { Mode } from "@/core/transit/types";
import type { InterestSignup } from "@/server/interest";

interface Interest {
  open: boolean;
  signups: InterestSignup[];
}

/** People who asked to be contacted, and the routes they suggested. */
export default function InterestPanel() {
  const { data, error, busy, run } = useLabData<Interest>("/interest");
  const remove = (id: string, question: string) => {
    if (!window.confirm(question)) return;
    void run(async () => {
      await api.labDelete(`interest?id=${encodeURIComponent(id)}`);
      return api.lab<Interest>("/interest");
    });
  };
  if (!data) return <p className="mt-8 text-sm">{error ?? "Loading…"}</p>;
  return (
    <Section
      title={`Interest sign-ups (${data.signups.length})`}
      action={
        data.signups.length > 0 && (
          <Button size="sm" variant="ghost" disabled={busy} onClick={() => remove("all", "Delete every sign-up? This can't be undone.")}>
            Delete all
          </Button>
        )
      }
    >
      {error && <p className="mb-2 text-sm text-destructive">{error}</p>}
      <p className="max-w-prose text-sm text-muted-foreground">
        {data.open
          ? "The page at /interest is open. Use these details only to invite people."
          : "The page is closed. Set KOMYUT_INTEREST=on after ethics clearance to open it."}{" "}
        Suggested routes are Tier 3 leads: trace and verify them before they enter the dataset.
      </p>
      <ul className="mt-3 divide-y border-y text-sm">
        {data.signups.map((signup) => (
          <li key={signup.id} className="py-3">
            <p>
              <span className="font-semibold">{signup.name}</span>, {signup.email}
            </p>
            <p className="text-muted-foreground">
              {signup.phone}, {signup.rides_weekly ? "rides weekly" : "rides less than weekly"}
              {signup.modes.length > 0 && `, ${signup.modes.map((mode) => MODE_CONFIG[mode as Mode].label).join(", ")}`}
            </p>
            {signup.usual_routes && <p>Usual routes: {signup.usual_routes}</p>}
            {signup.route_suggestion && <p>Suggested route: {signup.route_suggestion}</p>}
            <Button size="sm" variant="ghost" className="mt-1" disabled={busy} onClick={() => remove(signup.id, `Delete ${signup.name}'s sign-up?`)}>
              Delete
            </Button>
          </li>
        ))}
      </ul>
    </Section>
  );
}
