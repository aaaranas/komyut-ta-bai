"use client";

import dynamic from "next/dynamic";
import Link from "next/link";
import LegTimeline from "@/components/plan/LegTimeline";
import { useTrip } from "@/components/providers/TripProvider";
import { Button } from "@/components/ui/button";
import { allows, tripNeedsLocation } from "@/core/sensing/consent";
import { getStop } from "@/core/transit/catalog";
import { useConsent } from "@/lib/consent";

const JourneyMap = dynamic(() => import("@/components/plan/JourneyMap"), {
  ssr: false,
  loading: () => <div className="h-64 w-full rounded-xl bg-muted" />,
});

/** The trip under way: steps, "I'm on this ride", and what is being shared. */
export default function TripView() {
  const { trip, locationState, wakeLock, ridingRouteId, end } = useTrip();
  const consent = useConsent();

  if (!trip) {
    return (
      <main className="mx-auto w-full max-w-xl flex-1 px-4 pb-16 pt-8">
        <h1 className="text-2xl font-extrabold tracking-tight">No active trip</h1>
        <p className="mt-2 text-muted-foreground">Plan a trip and tap Start trip to follow it here and get alerts along the way.</p>
        <Button asChild size="lg" className="mt-5">
          <Link href="/">Plan a trip</Link>
        </Button>
      </main>
    );
  }

  const sharing = allows(consent, "ride_sharing");
  return (
    <main className="mx-auto w-full max-w-xl flex-1 px-4 pb-16 pt-6">
      <h1 className="text-2xl font-extrabold leading-tight tracking-tight">
        To {getStop(trip.destination_id)?.name}
      </h1>
      <p className="mt-2 text-sm text-muted-foreground">
        {locationState === "blocked"
          ? "Location is blocked for this site, so nothing is shared. Trip alerts still work."
          : locationState === "on"
            ? `Your location stays on this phone. ${sharing && ridingRouteId ? "Others see only the stop your vehicle is near." : "Nothing is shown to others."}`
            : tripNeedsLocation(consent) && locationState === "off"
              ? "Sign in under Me to share travel times or answer prompts on this trip."
              : "Location is off for this trip. Trip alerts still work."}
      </p>
      {locationState === "on" && (wakeLock === "refused" || wakeLock === "unsupported") && (
        <p className="mt-2 text-sm font-medium text-warn">Keep the app open with the screen on. Location stops in the background.</p>
      )}
      <div className="mt-5">
        <LegTimeline itinerary={trip.itinerary} active />
      </div>
      <div className="mt-5">
        <JourneyMap itinerary={trip.itinerary} className="h-64" />
      </div>
      <Button size="lg" className="mt-6 w-full" onClick={() => void end()}>
        End trip
      </Button>
    </main>
  );
}
