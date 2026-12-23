"use client";

import { CircleCheck, Clock, Milestone, Users } from "lucide-react";
import { useState } from "react";
import { useConditions } from "@/components/providers/ConditionsProvider";
import { useIdentity } from "@/components/providers/IdentityProvider";
import { useTrip } from "@/components/providers/TripProvider";
import RoutePlate from "@/components/common/RoutePlate";
import { Button } from "@/components/ui/button";
import { Choice } from "@/components/ui/choice";
import { Sheet } from "@/components/ui/sheet";
import { allows } from "@/core/sensing/consent";
import { ADDITIVE_EFFECT } from "@/core/sensing/policy";
import { getRoute, stopInScope } from "@/core/transit/catalog";
import { markAnswered } from "@/lib/answered";
import { api, errorMessage, type ReportInput } from "@/lib/api";
import { useConsent } from "@/lib/consent";
import { routeTitle } from "@/lib/presentation";

type Report = Pick<ReportInput, "category" | "kind" | "details">;

/** Each answer is sent as an ordinary report and checked like any other. */
const ANSWERS: { label: string; Icon: typeof Clock; report: Report }[] = [
  { label: "Normal", Icon: CircleCheck, report: { category: "delay", kind: "clearance" } },
  { label: "Delayed", Icon: Clock, report: { category: "delay", details: { delay_mins: ADDITIVE_EFFECT.default_delay_mins } } },
  { label: "Full", Icon: Users, report: { category: "full_vehicle" } },
  { label: "Detoured", Icon: Milestone, report: { category: "road_disruption", details: { road_status: "slow" } } },
];

/** One-tap question at the end of a trip. */
export default function CheckInSheet() {
  const { finished, closeCheckIn } = useTrip();
  const { canContribute } = useIdentity();
  const { refresh } = useConditions();
  const consent = useConsent();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [picked, setPicked] = useState<string | null>(null);

  const rides = finished?.trip.itinerary.legs.filter((leg) => leg.kind === "ride") ?? [];
  // Never guess between planned rides: a wrong one would become a false report.
  const routeId = finished?.route_id ?? picked ?? (rides.length === 1 ? rides[0].route.id : null);
  const route = routeId ? getRoute(routeId) : undefined;
  const stopId = rides.find((leg) => leg.route.id === routeId)?.from.id ?? route?.stop_ids.find(stopInScope);
  if (!finished || !canContribute || !allows(consent, "reporting")) return null;

  const send = async (report: Report) => {
    if (!route || !stopId) return;
    setBusy(true);
    setError(null);
    try {
      const receipt = await api.submitReport({ ...report, stop_id: stopId, route_id: route.id });
      markAnswered(receipt.event_id);
      void refresh();
      closeCheckIn();
    } catch (caught) {
      setError(errorMessage(caught, "Your check-in couldn't be sent."));
      setBusy(false);
    }
  };

  return (
    <Sheet title="How was your ride?" onClose={closeCheckIn}>
      {finished.route_id || rides.length === 1 ? (
        <p className="mt-1 text-base text-muted-foreground">{route && routeTitle(route)}</p>
      ) : (
        <fieldset className="mt-2">
          <legend className="text-base text-muted-foreground">Which ride do you want to tell us about?</legend>
          <div className="mt-2 flex flex-wrap gap-2">
            {rides.map((leg) => (
              <Choice key={leg.route.id} selected={leg.route.id === routeId} onClick={() => setPicked(leg.route.id)}>
                <RoutePlate route={leg.route} size="sm" className="mr-2" />
                {routeTitle(leg.route)}
              </Choice>
            ))}
          </div>
        </fieldset>
      )}
      <div className="mt-4 grid grid-cols-2 gap-2">
        {ANSWERS.map(({ label, Icon, report }) => (
          <Button
            key={label}
            variant="outline"
            disabled={busy || !route}
            className="h-20 flex-col text-base"
            onClick={() => void send(report)}
          >
            <Icon className="size-6!" />
            {label}
          </Button>
        ))}
      </div>
      {error && (
        <p className="mt-3 text-sm text-destructive" role="alert">
          {error}
        </p>
      )}
      <Button size="lg" variant="ghost" className="mt-2 w-full" disabled={busy} onClick={closeCheckIn}>
        Skip
      </Button>
    </Sheet>
  );
}
