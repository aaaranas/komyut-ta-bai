"use client";

import Link from "next/link";
import EventRow from "@/components/alerts/EventRow";
import { WeatherLine } from "@/components/alerts/WeatherPanel";
import { useConditions } from "@/components/providers/ConditionsProvider";
import { Button } from "@/components/ui/button";

const SHOWN = 4;

/** The most confident live events, then the way to add one. */
export default function LiveNow() {
  const { snapshot, status } = useConditions();
  const events = [...(snapshot?.events ?? [])].sort((a, b) => b.confidence - a.confidence);

  return (
    <section aria-labelledby="live-now">
      <div className="flex items-baseline justify-between">
        <h2 id="live-now" className="text-base font-bold">
          Alerts
        </h2>
        {events.length > 0 && (
          <Link href="/alerts" className="text-sm text-muted-foreground hover:text-foreground">
            See all {events.length}
          </Link>
        )}
      </div>
      <WeatherLine weather={snapshot?.weather ?? null} />

      {status === "loading" ? (
        <p className="py-3 text-sm text-muted-foreground">Checking conditions…</p>
      ) : status === "unavailable" ? (
        <p className="py-3 text-sm text-muted-foreground">
          Alerts can&apos;t be loaded. Check your connection.
        </p>
      ) : events.length === 0 ? (
        <p className="py-3 text-sm text-muted-foreground">
          No verified alerts right now.{(snapshot?.pending.length ?? 0) > 0 && ` ${snapshot!.pending.length} waiting for confirmation.`}
        </p>
      ) : (
        <ul className="divide-y">
          {events.slice(0, SHOWN).map((event) => (
            <li key={event.id}>
              <EventRow event={event} variant="brief" />
            </li>
          ))}
        </ul>
      )}

      <Button asChild variant="outline" className="mt-3">
        <Link href="/report">Report a problem</Link>
      </Button>
    </section>
  );
}
