"use client";

import { ChevronRight } from "lucide-react";
import Link from "next/link";
import { ConfidenceBar, EventBadges } from "@/components/common/badges";
import RoutePlate from "@/components/common/RoutePlate";
import type { PublicEvent } from "@/core/snapshot";
import { getRoute, getStop } from "@/core/transit/catalog";
import { formatAge, minutesBetween } from "@/core/transit/time";
import { useNow } from "@/hooks/useNow";
import { CATEGORY_CONFIG, eventHeadline, routeTitle } from "@/lib/presentation";

export function sourcesText(event: PublicEvent): string {
  const commuters = event.independent_sources - event.official_sources;
  const parts = [];
  if (commuters > 0) parts.push(`${commuters} commuter${commuters === 1 ? "" : "s"}`);
  if (event.official_sources > 0) parts.push(`${event.official_sources} official source${event.official_sources === 1 ? "" : "s"}`);
  return parts.join(" and ");
}

/** One event as a link to its details: what, where, which ride, how sure, and when. */
export default function EventRow({
  event,
  variant = "full",
}: {
  event: PublicEvent;
  /** `trip` adds what it does to the trip; `brief` drops the confidence. */
  variant?: "brief" | "trip" | "full";
}) {
  const now = useNow();
  const { Icon, hex } = CATEGORY_CONFIG[event.category];
  const stop = getStop(event.stop_id);
  const route = event.route_id ? getRoute(event.route_id) : undefined;

  return (
    <Link href={`/alerts/${encodeURIComponent(event.id)}`} className="group flex gap-3 rounded-lg py-3.5">
      <span className="mt-0.5 grid size-10 shrink-0 place-items-center rounded-lg text-white" style={{ backgroundColor: hex }} aria-hidden="true">
        <Icon className="size-5" />
      </span>
      <span className="min-w-0 flex-1">
        <span className="block text-base font-semibold leading-snug">{eventHeadline(event.category, event.details)}</span>
        <span className="block text-sm text-muted-foreground">
          {stop ? `${stop.name}, ${stop.municipality}` : event.stop_id}
        </span>
        {route && (
          <span className="mt-1 flex items-center gap-2 text-sm">
            <RoutePlate route={route} size="sm" />
            <span className="truncate">{routeTitle(route)}</span>
          </span>
        )}
        {variant === "trip" && <span className="mt-1.5 block text-sm">{event.consequence}</span>}
        <span className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1.5 text-xs text-muted-foreground">
          <EventBadges event={event} />
          {variant === "full" && <ConfidenceBar value={event.confidence} />}
          <span>{formatAge(minutesBetween(event.last_observed_at, now))}</span>
        </span>
      </span>
      <ChevronRight className="mt-1 size-4 shrink-0 text-muted-foreground transition-transform group-hover:translate-x-1" aria-hidden="true" />
    </Link>
  );
}
