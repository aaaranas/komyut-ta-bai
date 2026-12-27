"use client";

import { useEffect, useState } from "react";
import { useTrip } from "@/components/providers/TripProvider";
import { watchLocation, type Fix } from "@/lib/location";

/** The rider's choice for this visit, kept while they move between screens. Null follows the active trip. */
let remembered: boolean | null = null;

export interface OwnLocation {
  shown: boolean;
  fix: Fix | null;
  problem: "blocked" | "unavailable" | null;
  show: (on: boolean) => void;
}

/**
 * This phone's position for the live map. It is read after the rider asks for
 * it, or while a trip already reads it, and it never leaves the phone.
 */
export function useOwnLocation(): OwnLocation {
  const { location, locationState } = useTrip();
  const [choice, setChoice] = useState(remembered);
  const [own, setOwn] = useState<Fix | null>(null);
  const [problem, setProblem] = useState<OwnLocation["problem"]>(null);
  const onTrip = locationState === "on";
  const shown = choice ?? onTrip;
  const reading = shown && !onTrip;

  const show = (on: boolean) => {
    remembered = on;
    setProblem(null);
    setChoice(on);
  };

  useEffect(() => {
    if (!reading) return;
    const stop = watchLocation(
      (fix) => {
        setProblem(null);
        setOwn(fix);
      },
      (blocked) => {
        setProblem(blocked ? "blocked" : "unavailable");
        if (blocked) setChoice((remembered = false));
      }
    );
    return () => {
      stop();
      setOwn(null);
    };
  }, [reading]);

  return { shown, fix: shown ? (onTrip ? location : own) : null, problem, show };
}
