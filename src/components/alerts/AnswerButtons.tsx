"use client";

import { Loader2 } from "lucide-react";
import { useState } from "react";
import { ContributionGate } from "@/components/auth/Identity";
import { useConditions } from "@/components/providers/ConditionsProvider";
import { Button } from "@/components/ui/button";
import type { PublicEvent } from "@/core/snapshot";
import { markAnswered, useAnsweredEvents } from "@/lib/answered";
import { api, errorMessage } from "@/lib/api";

type Answer = "confirmation" | "clearance";

/**
 * Confirm or clear an event. "Yes" counts as a confirmation and "No" as a
 * clearance; "Not sure" sends nothing at all.
 */
export default function AnswerButtons({
  event,
  onDone,
  gated = true,
}: {
  event: PublicEvent;
  onDone?: () => void;
  /** Off where sign-in and consent were already checked. */
  gated?: boolean;
}) {
  const { refresh } = useConditions();
  const answered = useAnsweredEvents().includes(event.id);
  const [busy, setBusy] = useState<Answer | null>(null);
  const [error, setError] = useState<string | null>(null);
  const pending = event.status === "pending";

  const answer = async (kind: Answer) => {
    setBusy(kind);
    setError(null);
    try {
      await api.submitReport({
        category: event.category,
        kind,
        stop_id: event.stop_id,
        route_id: event.route_id,
        details: event.details,
      });
      markAnswered(event.id);
      await refresh();
      onDone?.();
    } catch (caught) {
      setError(errorMessage(caught, "Your answer couldn't be sent."));
    } finally {
      setBusy(null);
    }
  };

  if (event.replay) return <p className="mt-3 text-sm text-muted-foreground">This is a replayed scenario, so it can&apos;t be answered.</p>;
  if (answered && !busy) return <p className="mt-3 text-sm text-muted-foreground">You already answered this one. Salamat!</p>;

  const buttons = (
    <div className="mt-3">
      <div className="grid grid-cols-2 gap-2">
        {(["confirmation", "clearance"] as const).map((kind) => (
          <Button key={kind} size="lg" variant="outline" disabled={busy !== null} onClick={() => void answer(kind)}>
            {busy === kind && <Loader2 className="animate-spin" />}
            {pending ? (kind === "confirmation" ? "Yes, I see it" : "No, it's not there") : kind === "confirmation" ? "Still here" : "It has cleared"}
          </Button>
        ))}
      </div>
      {pending && (
        <Button
          size="lg"
          variant="ghost"
          className="mt-1 w-full"
          disabled={busy !== null}
          onClick={() => {
            markAnswered(event.id);
            onDone?.();
          }}
        >
          Not sure
        </Button>
      )}
      {error && (
        <p className="mt-2 text-sm text-destructive" role="alert">
          {error}
        </p>
      )}
    </div>
  );
  return gated ? <ContributionGate compact>{buttons}</ContributionGate> : buttons;
}
