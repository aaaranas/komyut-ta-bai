"use client";

import { ArrowLeft, Loader2, Pencil, Plus, Trash2, Undo2 } from "lucide-react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useMemo, useState } from "react";
import RoutePlate from "@/components/common/RoutePlate";
import RouteEditor, { type StoredDraft } from "@/components/lab/RouteEditor";
import { useLabData } from "@/components/lab/parts";
import { useConditions } from "@/components/providers/ConditionsProvider";
import { Button } from "@/components/ui/button";
import { normalizeRoute } from "@/core/transit/normalize";
import { draftFromRoute, EMPTY_DRAFT, returnTrip, type RouteDraft } from "@/core/transit/route-draft";
import { api } from "@/lib/api";
import { routeSubtitle, routeTitle } from "@/lib/presentation";
import { readJson, STORAGE_KEYS, writeJson, writeString } from "@/lib/storage";
import type { routeMakerData, saveRoute } from "@/server/route-maker";

export type RouteMakerData = Awaited<ReturnType<typeof routeMakerData>>;
type Saved = Awaited<ReturnType<typeof saveRoute>>;

/**
 * Lists the routes and opens the editor. The draft lives on this device until
 * it is saved, because putting a route in use reloads every screen.
 */
export default function RouteMaker() {
  const router = useRouter();
  const params = useSearchParams();
  const savedId = params.get("saved");
  // In the address, so a reload (or a new dataset arriving) comes back to the editor.
  const editing = params.has("editing");
  const { refresh } = useConditions();
  const { data, error, busy, run, reload } = useLabData<RouteMakerData>("/routes");
  const [asking, setAsking] = useState<string | null>(null);
  // The page renders on the server first, where there is no storage; data only arrives in the browser.
  // eslint-disable-next-line react-hooks/exhaustive-deps -- storage is read again when the editor opens or closes
  const waiting = useMemo(() => (data ? readJson<StoredDraft | null>(STORAGE_KEYS.routeDraft, null) : null), [data, editing]);

  const open = (next: RouteDraft, line: StoredDraft["line"] = null) => {
    writeJson(STORAGE_KEYS.routeDraft, { draft: next, line } satisfies StoredDraft);
    router.push("/lab/routes?editing");
  };
  const edit = (id: string) => {
    const from = data && draftFromRoute(id, data.dataset);
    if (from) open(from, data.dataset.geometry[id] ?? null);
  };

  if (!data) {
    return (
      <div className="space-y-3 text-sm">
        <h1 className="text-2xl font-bold">Route maker</h1>
        {error ? (
          <>
            <p className="text-destructive">{error}</p>
            <p>
              <Link href="/lab" className="font-semibold underline">
                Open the research console
              </Link>{" "}
              to sign in, then come back here.
            </p>
          </>
        ) : (
          <p className="flex items-center gap-2 text-muted-foreground">
            <Loader2 className="size-4 animate-spin" /> Loading…
          </p>
        )}
      </div>
    );
  }

  if (editing && waiting) {
    return (
      <RouteEditor
        stored={waiting}
        data={data}
        onClose={(draft) => {
          // Opened and left as it was: nothing to come back to.
          const before = draft.id === null ? EMPTY_DRAFT : draftFromRoute(draft.id, data.dataset);
          if (JSON.stringify(draft) === JSON.stringify(before)) writeString(STORAGE_KEYS.routeDraft, null);
          router.replace("/lab/routes");
        }}
        onSaved={(saved: Saved) => {
          writeString(STORAGE_KEYS.routeDraft, null);
          writeJson(STORAGE_KEYS.routeSaved, saved);
          router.replace(`/lab/routes?saved=${encodeURIComponent(saved.route_id)}`);
          void reload();
          void refresh();
        }}
      />
    );
  }

  const saved = savedId ? readJson<Saved | null>(STORAGE_KEYS.routeSaved, null) : null;
  const routes = data.dataset.routes.map(normalizeRoute);
  const remove = (id: string) =>
    run(async () => {
      await api.labDelete(`routes?id=${encodeURIComponent(id)}`);
      setAsking(null);
      await refresh();
      return api.lab<RouteMakerData>("/routes");
    });

  return (
    <div className="mx-auto max-w-3xl">
      <Link href="/lab" className="inline-flex min-h-11 items-center gap-1.5 text-sm font-semibold">
        <ArrowLeft className="size-4" /> Research console
      </Link>
      <h1 className="text-2xl font-bold">Route maker</h1>
      <p className="mt-1 max-w-prose text-sm text-muted-foreground">
        Pin the stops on the map and the line follows the road between them. A saved route is used for trips right away.
      </p>

      {data.storage === "temporary" && (
        <p className="mt-4 rounded-lg bg-warn-soft px-3 py-2.5 text-sm">
          <strong>Routes saved now can disappear.</strong> This server has no database, so its storage is cleared when it
          restarts. Set <code>DATABASE_URL</code> before you make real routes.
        </p>
      )}
      {data.frozen && (
        <p className="mt-4 rounded-lg bg-warn-soft px-3 py-2.5 text-sm">
          The dataset is frozen for the evaluation, so routes can&apos;t be changed. Unfreeze it in the research console, under Dataset.
        </p>
      )}
      {error && <p className="mt-4 text-sm text-destructive">{error}</p>}

      {saved && saved.route_id === savedId && (
        <div role="status" className="mt-4 rounded-lg border-[1.5px] border-foreground bg-card p-4">
          <p className="font-semibold">Saved: {saved.name}</p>
          {saved.warnings.length > 0 && (
            <ul className="mt-2 list-disc space-y-1 pl-5 text-sm">
              {saved.warnings.map((warning) => (
                <li key={warning}>{warning}</li>
              ))}
            </ul>
          )}
          <Button
            variant="outline"
            className="mt-3"
            onClick={() => {
              const from = draftFromRoute(saved.route_id, data.dataset);
              if (from) open(returnTrip(from));
            }}
          >
            <Undo2 /> Make the return trip
          </Button>
        </div>
      )}

      {waiting && !data.frozen && (
        <div className="mt-4 flex flex-wrap items-center gap-3 rounded-lg border p-4">
          <p className="min-w-0 flex-1 text-sm">You have an unfinished route on this device.</p>
          <Button onClick={() => router.push("/lab/routes?editing")}>Continue it</Button>
          <Button
            variant="outline"
            onClick={() => {
              writeString(STORAGE_KEYS.routeDraft, null);
              void reload();
            }}
          >
            Discard
          </Button>
        </div>
      )}

      {!waiting && (
        <Button size="lg" className="mt-5" disabled={data.frozen} onClick={() => open(EMPTY_DRAFT)}>
          <Plus /> New route
        </Button>
      )}

      <h2 className="mt-8 text-base font-bold">Routes ({routes.length})</h2>
      {routes.length === 0 && <p className="mt-2 text-sm text-muted-foreground">None yet.</p>}
      <ul className="mt-2 divide-y">
        {routes.map((route) => (
          <li key={route.id} className="flex flex-wrap items-center gap-3 py-3">
            <RoutePlate route={route} />
            <div className="min-w-0 flex-1 basis-40">
              <p className="font-semibold">{routeTitle(route)}</p>
              <p className="text-sm text-muted-foreground">
                {routeSubtitle(route)}, {route.stop_ids.length} stops
                {route.provenance.status === "unverified" && ", unverified"}
                {!data.dataset.geometry[route.id] && route.mode !== "ferry" && ", no road line"}
              </p>
            </div>
            {asking === route.id ? (
              <div className="flex gap-2">
                <Button variant="destructive" disabled={busy} onClick={() => void remove(route.id)}>
                  Delete route
                </Button>
                <Button variant="outline" disabled={busy} onClick={() => setAsking(null)}>
                  Keep
                </Button>
              </div>
            ) : (
              <div className="flex gap-2">
                <Button variant="outline" disabled={data.frozen || Boolean(waiting)} onClick={() => edit(route.id)}>
                  <Pencil /> Edit
                </Button>
                <Button variant="outline" size="icon" aria-label={`Delete ${route.name}`} disabled={data.frozen} onClick={() => setAsking(route.id)}>
                  <Trash2 />
                </Button>
              </div>
            )}
          </li>
        ))}
      </ul>
      {waiting && routes.length > 0 && <p className="mt-2 text-sm text-muted-foreground">Finish or discard the unfinished route to edit another.</p>}
    </div>
  );
}
