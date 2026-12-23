"use client";

import { useCallback, useEffect, useState } from "react";
import { api, errorMessage } from "@/lib/api";

export const select = "h-11 rounded-md border bg-background px-2 text-sm";

export function Section({ title, children, action }: { title: string; children: React.ReactNode; action?: React.ReactNode }) {
  return (
    <section className="mt-10">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="text-base font-bold">{title}</h2>
        {action}
      </div>
      <div className="mt-3">{children}</div>
    </section>
  );
}

/** Loads one console panel and runs its actions; an action may return the new data. */
export function useLabData<T>(path: string) {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const run = useCallback(async (task: () => Promise<T | void>) => {
    setBusy(true);
    setError(null);
    try {
      const next = await task();
      if (next) setData(next);
    } catch (caught) {
      setError(errorMessage(caught, "That didn't work."));
    } finally {
      setBusy(false);
    }
  }, []);
  const reload = useCallback(() => run(() => api.lab<T>(path)), [path, run]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void reload();
  }, [reload]);
  return { data, error, busy, run, reload };
}
