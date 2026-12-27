"use client";

import { MapPin, MapPinOff, X } from "lucide-react";
import Link from "next/link";
import { useTrip } from "@/components/providers/TripProvider";
import { Button } from "@/components/ui/button";
import { getStop } from "@/core/transit/catalog";

/** Shown on every screen while a trip is active, with the location indicator and its one-tap stop. */
export default function TripBar() {
  const { trip, locationState, pauseLocation, message, dismissMessage, end } = useTrip();

  return (
    <>
      {trip && (
        <div className="border-t bg-card" role="region" aria-label="Active trip">
          <div className="mx-auto flex max-w-6xl flex-wrap items-center gap-x-3 gap-y-1 px-4 py-2">
            <Link href="/trip" className="min-w-0 flex-1 py-1 text-sm font-semibold underline-offset-4 hover:underline">
              <span className="block truncate">Trip to {getStop(trip.destination_id)?.name}</span>
            </Link>
            {(locationState === "on" || locationState === "paused") && (
              <button
                type="button"
                onClick={() => pauseLocation(locationState === "on")}
                className="inline-flex min-h-11 items-center gap-1.5 rounded-lg px-2 text-sm font-medium hover:bg-accent"
              >
                {locationState === "on" ? (
                  <>
                    <MapPin className="size-4 text-live" /> Location on. <span className="underline underline-offset-4">Stop</span>
                  </>
                ) : (
                  <>
                    <MapPinOff className="size-4" /> Location off. <span className="underline underline-offset-4">Resume</span>
                  </>
                )}
              </button>
            )}
            <Button size="sm" variant="outline" onClick={() => void end()}>End trip</Button>
          </div>
        </div>
      )}
      {message && (
        <div className="border-t bg-muted" role="status">
          <div className="mx-auto flex max-w-6xl items-center gap-3 px-4 py-1.5">
            <p className="flex-1 text-sm">{message}</p>
            <Button size="icon" variant="ghost" aria-label="Dismiss" onClick={dismissMessage}>
              <X />
            </Button>
          </div>
        </div>
      )}
    </>
  );
}
