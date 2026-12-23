"use client";

import Link from "next/link";
import { useConditions } from "@/components/providers/ConditionsProvider";

/** Says so when live conditions stop reaching the planner; silent while they work. */
export default function LiveStatus() {
  const { status } = useConditions();
  if (status === "live" || status === "loading") return null;
  return (
    <Link href="/alerts" className="inline-flex min-h-11 items-center text-xs font-semibold text-warn">
      {status === "stale" ? "Alerts not updating" : "Alerts offline"}
    </Link>
  );
}
