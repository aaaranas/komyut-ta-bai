"use client";

import PageTitle from "@/components/common/PageTitle";
import { ArrowLeft } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import AnswerButtons from "@/components/alerts/AnswerButtons";
import { sourcesText } from "@/components/alerts/EventRow";
import { ContributionGate } from "@/components/auth/Identity";
import { EventBadges } from "@/components/common/badges";
import RoutePlate from "@/components/common/RoutePlate";
import { useConditions } from "@/components/providers/ConditionsProvider";
import { Button } from "@/components/ui/button";
import { HAZARD_SOURCES } from "@/core/hazards/sources";
import { CATEGORY_POLICY, DEFAULT_PARAMS } from "@/core/sensing/policy";
import type { PublicEvent } from "@/core/snapshot";
import { getRoute, getStop } from "@/core/transit/catalog";
import { formatAge, formatDuration, minutesBetween } from "@/core/transit/time";
import { useMyTripEvents } from "@/hooks/useMyTripEvents";
import { useNow } from "@/hooks/useNow";
import { api, errorMessage } from "@/lib/api";
import { CATEGORY_CONFIG, eventHeadline, routeTitle } from "@/lib/presentation";

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="mt-7">
      <h2 className="text-base font-bold">{title}</h2>
      <div className="mt-1.5 text-base">{children}</div>
    </section>
  );
}

function expiryText(event: PublicEvent, now: Date): string {
  if (event.status === "pending") return "If nobody confirms it, it is dropped without ever changing a route.";
  if (event.blocking && CATEGORY_POLICY[event.category].clearance_required) {
    return "A closure stays until people or an official source say it has cleared.";
  }
  if (!event.expires_at) return "It fades as reports get older.";
  const left = (new Date(event.expires_at).getTime() - now.getTime()) / 60_000;
  return `Fades in about ${formatDuration(Math.max(left, 1))} unless someone confirms it.`;
}

export default function AlertDetail({ id }: { id: string }) {
  const { eventsById, status } = useConditions();
  const event = eventsById.get(id);

  return (
    <main className="mx-auto w-full max-w-xl flex-1 px-4 pb-16 pt-5">
      <Link href="/alerts" className="inline-flex min-h-11 items-center gap-1 text-sm text-muted-foreground hover:text-foreground">
        <ArrowLeft className="size-4" />
        All alerts
      </Link>
      {event ? (
        <Detail event={event} />
      ) : status === "loading" ? (
        <p className="mt-6 text-muted-foreground">Loading this alert…</p>
      ) : status === "unavailable" ? (
        <p className="mt-6 text-muted-foreground">Alerts can&apos;t be loaded without a connection.</p>
      ) : (
        <div className="mt-6">
          <PageTitle>This alert has ended</PageTitle>
          <p className="mt-2 text-muted-foreground">It cleared or got too old, so it no longer changes any route.</p>
        </div>
      )}
    </main>
  );
}

function Detail({ event }: { event: PublicEvent }) {
  const now = useNow();
  const mine = useMyTripEvents().filter((trip) => trip.events.some((e) => e.id === event.id));
  const stop = getStop(event.stop_id);
  const route = event.route_id ? getRoute(event.route_id) : undefined;
  const { Icon, hex } = CATEGORY_CONFIG[event.category];
  const percent = Math.round(event.confidence * 100);
  const official = event.official && HAZARD_SOURCES.find((source) => source.id === event.official!.source);

  return (
    <article>
      <h1 className="mt-2 flex items-start gap-2 text-2xl font-bold leading-tight tracking-tight">
        <span className="mt-0.5 shrink-0" style={{ color: hex }} aria-hidden="true">
          <Icon className="size-6" />
        </span>
        {eventHeadline(event.category, event.details)}
      </h1>
      <p className="mt-1 text-base text-muted-foreground">{stop ? `${stop.name}, ${stop.municipality}` : event.stop_id}</p>
      {route && (
        <p className="mt-2 flex items-center gap-2 text-base">
          <RoutePlate route={route} size="sm" />
          {routeTitle(route)}
        </p>
      )}
      <div className="mt-3">
        <EventBadges event={event} />
      </div>

      <Section title="What it means for you">
        <p>{event.status === "pending" ? "Not verified yet, so routes are unchanged. Stay alert if you pass here." : event.consequence}</p>
        {mine.map((trip) => (
          <p key={`${trip.name}-${trip.itinerary.legs.length}-${trip.itinerary.total_mins}`} className="mt-1 font-semibold">
            This is on {trip.active ? "your trip" : `your saved trip, ${trip.name}`}.
          </p>
        ))}
      </Section>

      <Section title="Is it still there?">
        <AnswerButtons event={event} />
        {!event.replay && <p className="mt-2 text-sm text-muted-foreground">Answer only if you can see it safely. Never go to a flooded place to check.</p>}
      </Section>

      <Section title="Why this confidence?">
        <p>
          <span className="font-semibold tabular-nums">{percent}%</span> from {sourcesText(event) || "no current source"}. Last seen{" "}
          {formatAge(minutesBetween(event.last_observed_at, now))}.
        </p>
        <ul className="mt-2 list-disc space-y-1 pl-5 text-sm text-muted-foreground">
          <li>Each person counts once. People whose past reports were right count more.</li>
          <li>Older reports count less every minute.</li>
          <li>
            It is verified at {Math.round(DEFAULT_PARAMS.publish * 100)}%, so one new reporter alone is never enough.
          </li>
          {event.opposing_sources > 0 && (
            <li>
              {event.opposing_sources} source{event.opposing_sources === 1 ? " says" : "s say"} it isn&apos;t there
              {event.contested ? ", and neither side is clearly ahead yet" : ""}.
            </li>
          )}
          {official && (
            <li>
              {official.name} record{event.official!.connection === "manual" && ", entered by hand by the researcher and not a live feed"}.
            </li>
          )}
          <li>It is a score, not a guarantee.</li>
        </ul>
      </Section>

      <Section title="How long it lasts">
        <p>{expiryText(event, now)}</p>
      </Section>

      {!event.replay && <FlagEvent id={event.id} />}
    </article>
  );
}

function FlagEvent({ id }: { id: string }) {
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  const flag = async (reason: "false" | "harmful") => {
    setBusy(true);
    try {
      await api.flagEvent(id, reason);
      setMessage("Thank you. The researcher will review it. The alert itself doesn't change.");
    } catch (caught) {
      setMessage(errorMessage(caught, "It couldn't be sent."));
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="mt-8 border-t pt-4">
      {message ? (
        <p role="status" className="text-sm">
          {message}
        </p>
      ) : !open ? (
        <Button variant="ghost" className="-ml-3 text-muted-foreground" onClick={() => setOpen(true)}>
          Something wrong with this report?
        </Button>
      ) : (
        <ContributionGate compact>
          <p className="text-sm">Flag it for the researcher to review:</p>
          <div className="mt-2 grid grid-cols-2 gap-2">
            <Button size="lg" variant="outline" disabled={busy} onClick={() => void flag("false")}>
              It&apos;s false
            </Button>
            <Button size="lg" variant="outline" disabled={busy} onClick={() => void flag("harmful")}>
              It&apos;s harmful
            </Button>
          </div>
        </ContributionGate>
      )}
    </section>
  );
}
