"use client";

import { ChevronRight, X } from "lucide-react";
import Link from "next/link";
import { planHref } from "@/components/search/JourneySearchForm";
import { Button } from "@/components/ui/button";
import { useMyTripEvents } from "@/hooks/useMyTripEvents";
import { eventHeadline } from "@/lib/presentation";
import { toggleSaved, useSavedTrips } from "@/lib/saved-trips";

/** Trips saved on this phone, with any verified problem on them right now. */
export default function SavedTrips() {
  const saved = useSavedTrips();
  const affected = useMyTripEvents().filter((trip) => !trip.active);
  if (saved.length === 0) return null;

  return (
    <section aria-labelledby="saved" className="mb-10">
      <h2 id="saved" className="text-base font-bold">
        Saved trips
      </h2>
      <ul className="mt-1 divide-y border-y">
        {saved.map((trip) => {
          const events = affected
            .filter((a) => a.origin_id === trip.fromId && a.destination_id === trip.toId)
            .flatMap((a) => a.events);
          return (
            <li key={`${trip.fromId}-${trip.toId}`} className="flex items-center gap-1">
              <Link href={planHref(trip.fromId, trip.toId)} className="flex min-h-14 min-w-0 flex-1 items-center gap-2 py-2.5">
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-base font-medium">
                    {trip.fromName} to {trip.toName}
                  </span>
                  <span className={events.length > 0 ? "block text-sm font-semibold text-warn" : "block text-sm text-muted-foreground"}>
                    {events.length > 0
                      ? `${eventHeadline(events[0].category, events[0].details)}. See other routes`
                      : "No verified problems"}
                  </span>
                </span>
                <ChevronRight className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
              </Link>
              <Button
                size="icon"
                variant="ghost"
                aria-label={`Remove ${trip.fromName} to ${trip.toName}`}
                className="text-muted-foreground"
                onClick={() => toggleSaved(trip)}
              >
                <X />
              </Button>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
