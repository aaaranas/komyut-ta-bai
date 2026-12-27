"use client";

import PageTitle from "@/components/common/PageTitle";
import { ArrowDown, ArrowLeft, ArrowUp, Loader2, Trash2 } from "lucide-react";
import dynamic from "next/dynamic";
import { useEffect, useMemo, useRef, useState } from "react";
import { select } from "@/components/lab/parts";
import type { RouteMakerData } from "@/components/lab/RouteMaker";
import StopCombobox from "@/components/search/StopCombobox";
import { Button } from "@/components/ui/button";
import { Choice } from "@/components/ui/choice";
import { Input } from "@/components/ui/input";
import { Segmented } from "@/components/ui/segmented";
import { describeFare, fareForDistance } from "@/core/transit/fare";
import { googleMapsUrl, readCoordinates } from "@/core/transit/coordinates";
import { isWithinCebu, nearest, type LatLng } from "@/core/transit/geo";
import { isDetour, joinLines, nearestLeg, type Line, type RoadLine } from "@/core/transit/road-line";
import { automaticName, draftProblems, draftStops, nameStops, type DraftPoint, type DraftStop, type RouteDraft } from "@/core/transit/route-draft";
import { METRO_CEBU_LGUS } from "@/core/transit/scope";
import type { Fare, StopType } from "@/core/transit/types";
import { api, errorMessage } from "@/lib/api";
import { MODE_CONFIG, MODE_ORDER } from "@/lib/presentation";
import { STORAGE_KEYS, writeJson } from "@/lib/storage";
import { cn } from "@/lib/utils";
import type { saveRoute } from "@/server/route-maker";

const RouteEditorMap = dynamic(() => import("@/components/lab/RouteEditorMap"), {
  ssr: false,
  loading: () => <div className="grid h-full place-items-center bg-muted text-sm text-muted-foreground">Loading map…</div>,
});

export interface StoredDraft {
  draft: RouteDraft;
  /** The line already saved for these points, kept until a point changes. */
  line: Line | null;
}
type Saved = Awaited<ReturnType<typeof saveRoute>>;
/** The answer for one exact list of points; a changed list needs a new one. */
type Road = { key: string } & ({ road: RoadLine } | { saved: Line } | { error: string });

const REDRAW_AFTER_MS = 600;
const OFF_ROAD_M = 25;
const EXAMPLE_KM = [3, 5, 10];

const picker = cn(select, "h-12 w-full rounded-lg border-input bg-card");
const keyOf = (points: readonly LatLng[]) => points.map((p) => `${p.lat.toFixed(6)},${p.lng.toFixed(6)}`).join(";");

function Field({ label, hint, children }: { label: string; hint?: string; children: React.ReactNode }) {
  return (
    <label className="block text-sm font-medium">
      {label}
      <span className="mt-1.5 block">{children}</span>
      {hint && <span className="mt-1 block text-xs font-normal text-muted-foreground">{hint}</span>}
    </label>
  );
}

function NumberField({ label, hint, value, onChange, step = "any" }: { label: string; hint?: string; value: number | null; onChange: (value: number | null) => void; step?: string }) {
  return (
    <Field label={label} hint={hint}>
      <Input
        type="number"
        inputMode="decimal"
        min={0}
        step={step}
        value={value ?? ""}
        onChange={(event) => onChange(event.target.value === "" || Number.isNaN(event.target.valueAsNumber) ? null : event.target.valueAsNumber)}
      />
    </Field>
  );
}

function Group({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="border-t pt-5">
      <h2 className="text-base font-bold">{title}</h2>
      <div className="mt-3 space-y-4">{children}</div>
    </section>
  );
}

function PointDetails({
  point,
  automatic,
  original,
  shared,
  municipalities,
  onChange,
}: {
  point: DraftPoint;
  /** The same stop with the name it gets when the field stays empty. */
  automatic: DraftStop;
  /** The stop as the dataset has it. */
  original: LatLng | undefined;
  /** How many other routes use the stop. */
  shared: number;
  municipalities: string[];
  onChange: (change: Partial<DraftStop>) => void;
}) {
  if (point.kind === "guide") {
    return <p className="pb-2 text-xs text-muted-foreground">Vehicles don&apos;t stop here. Drag the square on the map to the street the route takes.</p>;
  }
  return (
    <div className="space-y-3 pb-2 pt-1">
      <Field label="Stop name (optional)" hint="Empty: named after the street.">
        <Input placeholder={automatic.name} value={point.name} maxLength={80} onChange={(event) => onChange({ name: event.target.value })} />
      </Field>
      <div className="grid grid-cols-2 gap-3">
        <Field label="City or town">
          <select className={picker} value={point.municipality} onChange={(event) => onChange({ municipality: event.target.value })}>
            <option value="">Choose</option>
            {municipalities.map((name) => (
              <option key={name}>{name}</option>
            ))}
          </select>
        </Field>
        <Field label="Kind">
          <select className={picker} value={point.type} onChange={(event) => onChange({ type: event.target.value as StopType })}>
            <option value="street_stop">Street stop</option>
            <option value="terminal">Terminal</option>
            <option value="port">Port</option>
          </select>
        </Field>
      </div>
      {shared > 0 && (
        <p className="text-xs text-muted-foreground">
          {shared === 1 ? "Another route uses" : `${shared} other routes use`} this stop. Changes here apply there too, but the line there isn&apos;t redrawn.
        </p>
      )}
      {original && (original.lat !== point.lat || original.lng !== point.lng) && (
        <Button variant="outline" size="sm" onClick={() => onChange({ lat: original.lat, lng: original.lng })}>
          Put it back where it was
        </Button>
      )}
      <a href={googleMapsUrl(point)} target="_blank" rel="noreferrer" className="inline-flex min-h-11 items-center text-sm font-semibold underline">
        See this spot in Google Maps
      </a>
    </div>
  );
}

/** For a spot found elsewhere: a phone's GPS, a field log, or another map. */
function PasteLocation({ onAdd }: { onAdd: (at: LatLng) => void }) {
  const [text, setText] = useState("");
  const [problem, setProblem] = useState<string | null>(null);
  const add = () => {
    const at = readCoordinates(text);
    if (!at) {
      setProblem(
        text.includes("goo.gl")
          ? "Short links don't say where they lead. Open it, then copy the numbers instead."
          : "No location found. It should look like 10.2968, 123.8936."
      );
    } else if (!isWithinCebu(at)) setProblem("That is outside Cebu.");
    else {
      onAdd(at);
      setText("");
      setProblem(null);
    }
  };
  return (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        add();
      }}
    >
      <Field label="Or paste a location" hint="Coordinates, or a full Google Maps link. In Google Maps, hold a spot (right-click on a computer) to see its numbers.">
        <span className="flex gap-2">
          <Input value={text} placeholder="10.2968, 123.8936" onChange={(event) => setText(event.target.value)} />
          <Button type="submit" variant="outline" className="h-12" disabled={!text.trim()}>
            Pin it
          </Button>
        </span>
      </Field>
      {problem && (
        <p role="alert" className="mt-1 text-sm text-destructive">
          {problem}
        </p>
      )}
    </form>
  );
}

export default function RouteEditor({
  stored,
  data,
  onClose,
  onSaved,
}: {
  stored: StoredDraft;
  data: RouteMakerData;
  onClose: (draft: RouteDraft) => void;
  onSaved: (saved: Saved) => void;
}) {
  const [draft, setDraft] = useState(stored.draft);
  const [road, setRoad] = useState<Road | null>(() => (stored.line ? { key: keyOf(stored.draft.points), saved: stored.line } : null));
  const [selected, setSelected] = useState<number | null>(null);
  const [focus, setFocus] = useState<LatLng | null>(null);
  const mapBox = useRef<HTMLDivElement>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const { stops: allStops, routes } = data.dataset;

  const { points } = draft;
  const color = MODE_CONFIG[draft.mode].hex;
  const onWater = draft.mode === "ferry";
  const key = keyOf(points);
  const needsRoad = !onWater && points.length > 1;
  const current = needsRoad && road?.key === key ? road : null;
  const drawing = needsRoad && current === null;

  const set = <K extends keyof RouteDraft>(field: K, value: RouteDraft[K]) => setDraft((old) => ({ ...old, [field]: value }));
  const setPoints = (change: (old: DraftPoint[]) => DraftPoint[]) => setDraft((old) => ({ ...old, points: change(old.points) }));
  const changePoint = (index: number, change: Partial<DraftStop>) =>
    setPoints((old) => old.map((point, i) => (i === index ? ({ ...point, ...change } as DraftPoint) : point)));

  useEffect(() => {
    const line = road && "saved" in road && road.key === key ? road.saved : null;
    writeJson(STORAGE_KEYS.routeDraft, { draft, line } satisfies StoredDraft);
  }, [draft, road, key]);

  // Redraws the line a moment after the last change to the points.
  useEffect(() => {
    if (!drawing) return;
    let cancelled = false;
    const timer = setTimeout(() => {
      const request = key.split(";").map((pair) => pair.split(",").map(Number)).map(([lat, lng]) => ({ lat, lng }));
      api
        .labPost<RoadLine>("routes/line", { points: request })
        .then((next) => !cancelled && setRoad({ key, road: next }))
        .catch((caught) => !cancelled && setRoad({ key, error: errorMessage(caught, "Could not draw the line.") }));
    }, REDRAW_AFTER_MS);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [drawing, key]);

  /** What gets shown and saved: pins without a name take their street's. */
  const named = useMemo(() => {
    const streets = current && "road" in current ? current.road.streets : [];
    return { ...draft, points: nameStops(points, streets, allStops.map((stop) => stop.name)) };
  }, [draft, points, current, allStops]);
  const stops = draftStops(named.points);

  const legs = current && "road" in current ? current.road.legs : null;
  const { line, onRoad } = useMemo((): { line: Line; onRoad: boolean } => {
    if (legs) return { line: joinLines(legs.map((leg) => leg.line)), onRoad: true };
    if (current && "saved" in current) return { line: current.saved, onRoad: true };
    return { line: points.map((point) => [point.lng, point.lat]), onRoad: false };
  }, [legs, current, points]);

  const municipalities = useMemo(
    () => [...new Set([...METRO_CEBU_LGUS.map((lgu) => lgu.name as string), ...allStops.map((stop) => stop.municipality)])].sort((a, b) => a.localeCompare(b)),
    [allStops]
  );
  /** Routes sharing a stop with this one, so moving it doesn't surprise anyone. */
  const sharedBy = (id: string) => routes.filter((route) => route.id !== draft.id && route.stops.some((stop) => stop.stop_id === id)).length;

  const addStop = (stop: DraftStop) => {
    setPoints((old) => [...old, stop]);
    setSelected(points.length);
  };
  const addExisting = (id: string) => {
    const stop = allStops.find((item) => item.id === id);
    if (!stop) return;
    const { name, municipality, type, lat, lng } = stop;
    addStop({ kind: "stop", id, name, municipality, type, lat, lng });
    setFocus({ lat, lng });
  };
  const show = (index: number) => {
    setSelected(index);
    setFocus({ lat: points[index].lat, lng: points[index].lng });
    // On a phone the list is below the map; on a wide screen this does nothing.
    mapBox.current?.scrollIntoView({ block: "nearest" });
  };
  const addNew = (at: LatLng) =>
    // The nearest known stop's town is a starting point; the form shows it so it can be corrected.
    addStop({ kind: "stop", id: null, name: "", municipality: nearest(at, allStops, 1)[0]?.item.municipality ?? "", type: onWater ? "port" : "street_stop", ...at });
  const bend = (at: LatLng) => {
    if (!legs) return;
    const after = nearestLeg(legs, at) + 1;
    setPoints((old) => [...old.slice(0, after), { kind: "guide", ...at }, ...old.slice(after)]);
    setSelected(after);
  };
  const remove = (index: number) => {
    setPoints((old) => {
      const next = old.filter((_, i) => i !== index);
      // A guide point means nothing before the first stop or after the last.
      while (next[0]?.kind === "guide") next.shift();
      while (next.at(-1)?.kind === "guide") next.pop();
      return next;
    });
    setSelected(null);
  };
  const swap = (index: number, by: -1 | 1) => {
    if (!points[index + by]) return;
    setPoints((old) => {
      const next = [...old];
      [next[index], next[index + by]] = [next[index + by], next[index]];
      return next;
    });
    setSelected(index + by);
  };

  const problems = draftProblems(named);
  const fare: Fare | null =
    draft.base_fare === null
      ? null
      : draft.fare_kind === "flat"
        ? { kind: "flat", amount: draft.base_fare, discounted_amount: draft.discounted_fare ?? undefined }
        : draft.per_km === null || draft.base_km === null
          ? null
          : { kind: "distance", base_fare: draft.base_fare, base_km: draft.base_km, per_km: draft.per_km };

  const save = async () => {
    setSaving(true);
    setError(null);
    try {
      onSaved(await api.labPost<Saved>("routes", { draft: named, line: onRoad ? line : null }));
    } catch (caught) {
      setError(errorMessage(caught, "Could not save the route."));
      setSaving(false);
    }
  };

  const km = legs?.reduce((sum, leg) => sum + leg.km, 0);
  const carMinutes = legs?.reduce((sum, leg) => sum + leg.car_minutes, 0);
  const schedule = routes.find((route) => route.id === draft.id && (route.schedule || route.departures));
  const numbers = points.map((point, i) => (point.kind === "stop" ? points.slice(0, i + 1).filter((p) => p.kind === "stop").length : null));

  const chosen = selected === null ? undefined : points[selected];
  const details = chosen && selected !== null && (
    <PointDetails
      key={selected}
      point={chosen}
      automatic={named.points[selected] as DraftStop}
      original={chosen.kind === "stop" && chosen.id !== null ? allStops.find((stop) => stop.id === chosen.id) : undefined}
      shared={chosen.kind === "stop" && chosen.id !== null ? sharedBy(chosen.id) : 0}
      municipalities={municipalities}
      onChange={(change) => changePoint(selected, change)}
    />
  );

  return (
    <div>
      <button type="button" onClick={() => onClose(draft)} className="inline-flex min-h-11 items-center gap-1.5 text-sm font-semibold">
        <ArrowLeft className="size-4" /> All routes
      </button>
      <PageTitle>{draft.id ? "Edit route" : "New route"}</PageTitle>
      <p className="mt-1 text-sm text-muted-foreground">{draft.name.trim() || automaticName(named)}</p>

      <div className="mt-4 grid gap-6 lg:grid-cols-[minmax(0,1fr)_25rem]">
        <div className="lg:sticky lg:top-20 lg:self-start">
          <div ref={mapBox} className="h-[55dvh] scroll-mt-20 min-h-80 overflow-hidden rounded-lg border lg:h-[calc(100dvh-13rem)]">
            <RouteEditorMap
              stops={allStops}
              points={named.points}
              selected={selected}
              color={color}
              line={line}
              onRoad={onRoad}
              bothWays={draft.direction === "both_ways"}
              focus={focus}
              onAddStop={addNew}
              onPickStop={addExisting}
              onTapLine={bend}
              onSelect={setSelected}
              onMove={changePoint}
            />
          </div>
          {chosen && <div className="mt-3 rounded-lg bg-accent px-3 py-2 lg:hidden">{details}</div>}
          <div className="mt-2 text-sm" role="status">
            {onWater ? (
              <p className="text-muted-foreground">Ferry ports are joined by straight links.</p>
            ) : points.length < 2 ? (
              <p className="text-muted-foreground">Tap the map to pin a stop. The first tap zooms in; the next one drops the pin. White dots are stops that already exist: tap one to use it.</p>
            ) : drawing ? (
              <p className="flex items-center gap-2 text-muted-foreground">
                <Loader2 className="size-4 animate-spin" /> Following the road…
              </p>
            ) : current && "error" in current ? (
              <div className="flex flex-wrap items-center gap-3">
                <p className="min-w-0 flex-1 text-destructive">{current.error}</p>
                <Button variant="outline" size="sm" onClick={() => setRoad(null)}>
                  Try again
                </Button>
              </div>
            ) : legs ? (
              <p>
                <strong>{km!.toFixed(1)} km</strong> by road, about {Math.round(carMinutes!)} min for a car with no traffic.{" "}
                <span className="text-muted-foreground">Wrong street? Tap the line there, then drag the square onto the right one.</span>
              </p>
            ) : (
              <div className="flex flex-wrap items-center gap-3">
                <p className="min-w-0 flex-1 text-muted-foreground">This is the saved line. Changing a stop redraws all of it.</p>
                <Button variant="outline" size="sm" onClick={() => setRoad(null)}>
                  Redraw along the road
                </Button>
              </div>
            )}
          </div>
        </div>

        <div className="space-y-6">
          <section>
            <h2 className="text-base font-bold">Ride</h2>
            <div className="mt-3 space-y-4">
              <div role="group" aria-label="Type of ride" className="flex flex-wrap gap-2">
                {MODE_ORDER.map((mode) => {
                  const { Icon, label } = MODE_CONFIG[mode];
                  return (
                    <Choice key={mode} selected={draft.mode === mode} onClick={() => set("mode", mode)} className="min-h-11 px-3 text-sm">
                      <Icon className="size-4" /> {label}
                    </Choice>
                  );
                })}
              </div>
              <Field label="Route number" hint="What the sign says, e.g. 01K. Leave it empty if there is none.">
                <Input value={draft.code} maxLength={10} onChange={(event) => set("code", event.target.value)} />
              </Field>
            </div>
          </section>

          <Group title="Fare">
            <Segmented
              label="Kind of fare"
              value={draft.fare_kind}
              onChange={(kind) => set("fare_kind", kind)}
              options={[
                { value: "distance", label: "By distance" },
                { value: "flat", label: "One price" },
              ]}
            />
            {draft.fare_kind === "flat" ? (
              <div className="grid grid-cols-2 gap-3">
                <NumberField label="Fare (₱)" value={draft.base_fare} onChange={(value) => set("base_fare", value)} />
                <NumberField label="Discounted (₱)" hint="Empty: 20% off" value={draft.discounted_fare} onChange={(value) => set("discounted_fare", value)} />
              </div>
            ) : (
              <div className="grid grid-cols-3 items-end gap-3">
                <NumberField label="Minimum fare (₱)" value={draft.base_fare} onChange={(value) => set("base_fare", value)} />
                <NumberField label="Covers first (km)" value={draft.base_km} onChange={(value) => set("base_km", value)} />
                <NumberField label="Then per km (₱)" value={draft.per_km} onChange={(value) => set("per_km", value)} />
              </div>
            )}
            {fare && (
              <p className="text-sm text-muted-foreground">
                {describeFare(fare)}
                {fare.kind === "distance" && `: ${EXAMPLE_KM.map((d) => `${d} km is ₱${fareForDistance(fare, d).toFixed(2)}`).join(", ")}`}.
              </p>
            )}
          </Group>

          <Group title={`Stops (${stops.length})`}>
            <p className="text-sm text-muted-foreground">Tap the map to pin each stop, in travel order. Buildings and landmarks show up as you zoom in, and Satellite shows the street itself.</p>
            {points.length > 0 && (
              <ol className="divide-y rounded-lg border">
                {named.points.map((point, index) => {
                  const isOpen = selected === index;
                  const offRoad = current && "road" in current ? current.road.off_road_m[index] : 0;
                  const detour = legs && index > 0 && isDetour(legs[index - 1], points[index - 1], point);
                  return (
                    <li key={index} className={cn("px-3 py-2", isOpen && "bg-accent")}>
                      <div className="flex items-center gap-2">
                        <button type="button" aria-expanded={isOpen} onClick={() => (isOpen ? setSelected(null) : show(index))} className="flex min-h-11 min-w-0 flex-1 items-center gap-2.5 text-left">
                          {point.kind === "stop" ? (
                            <span className="grid size-6 shrink-0 place-items-center rounded-full text-xs font-bold text-white" style={{ backgroundColor: color }}>
                              {numbers[index]}
                            </span>
                          ) : (
                            <span className="mx-1.5 size-3 shrink-0 rounded-[2px] bg-foreground" />
                          )}
                          <span className="min-w-0">
                            <span className="block truncate text-sm font-semibold">
                              {point.kind === "guide" ? "Guide point" : point.name}
                            </span>
                            {point.kind === "stop" && <span className="block truncate text-xs text-muted-foreground">{point.municipality || "No city or town"}</span>}
                          </span>
                        </button>
                        <Button variant="ghost" size="icon" aria-label="Move earlier" disabled={index === 0} onClick={() => swap(index, -1)}>
                          <ArrowUp />
                        </Button>
                        <Button variant="ghost" size="icon" aria-label="Move later" disabled={index === points.length - 1} onClick={() => swap(index, 1)}>
                          <ArrowDown />
                        </Button>
                        <Button variant="ghost" size="icon" aria-label="Remove from route" onClick={() => remove(index)}>
                          <Trash2 />
                        </Button>
                      </div>
                      {point.kind === "stop" && offRoad > OFF_ROAD_M && <p className="pb-1 text-xs text-warn">{offRoad} m from the nearest road. Drag the pin closer.</p>}
                      {detour && <p className="pb-1 text-xs text-warn">The way here is a long detour. The pin may be on the wrong side of the road.</p>}
                      {isOpen && <div className="hidden lg:block">{details}</div>}
                    </li>
                  );
                })}
              </ol>
            )}
            <PasteLocation
              onAdd={(at) => {
                addNew(at);
                setFocus(at);
              }}
            />
            <details>
              <summary className="cursor-pointer py-2 text-sm font-semibold">Find an existing stop by name instead</summary>
              <div className="mt-2">
                <StopCombobox label="Existing stop" placeholder="Search existing stops" value={null} onChange={(stop) => stop && addExisting(stop.id)} />
              </div>
            </details>
            <Field label="This line shows">
              <select className={picker} value={draft.direction} onChange={(event) => set("direction", event.target.value as RouteDraft["direction"])}>
                <option value="one_way">One direction (add the return trip after saving)</option>
                <option value="both_ways">Both directions, on the same streets and stops</option>
              </select>
            </Field>
          </Group>

          <Group title="Service">
            {schedule && <p className="text-sm text-muted-foreground">This route also has hours by day from a QGIS upload. Those are kept and used instead of the times here.</p>}
            <div className="grid grid-cols-2 items-end gap-3">
              <Field label="First trip">
                <Input type="time" value={draft.first_trip} onChange={(event) => set("first_trip", event.target.value)} />
              </Field>
              <Field label="Last trip">
                <Input type="time" value={draft.last_trip} onChange={(event) => set("last_trip", event.target.value)} />
              </Field>
              <NumberField label="Minutes between vehicles" value={draft.headway_mins} onChange={(value) => set("headway_mins", value)} />
              <NumberField label="Minutes end to end" value={draft.duration_mins} onChange={(value) => set("duration_mins", value)} />
            </div>
            <Field label="How do you know the waiting time?">
              <select className={picker} value={draft.headway_evidence} onChange={(event) => set("headway_evidence", event.target.value as RouteDraft["headway_evidence"])}>
                <option value="estimate">It is an estimate</option>
                <option value="observed">I timed it in the field</option>
                <option value="published">It is published</option>
              </select>
            </Field>
          </Group>

          <Group title="Source">
            <Field label="Where the details come from">
              <Input value={draft.source} maxLength={200} placeholder="e.g. field ride, LTFRB franchise" onChange={(event) => set("source", event.target.value)} />
            </Field>
            <Field label="Kind of source">
              <select
                className={picker}
                value={draft.source_tier ?? ""}
                onChange={(event) => set("source_tier", event.target.value === "" ? null : (Number(event.target.value) as 1 | 2 | 3))}
              >
                <option value="">Not recorded</option>
                <option value="1">Tier 1: government or operator document</option>
                <option value="2">Tier 2: dispatcher, operator, or cooperative</option>
                <option value="3">Tier 3: community source</option>
              </select>
            </Field>
            <label className="flex min-h-11 items-center gap-3 text-sm font-medium">
              <input
                type="checkbox"
                className="size-5 accent-foreground"
                checked={draft.verified}
                onChange={(event) =>
                  setDraft((old) => ({ ...old, verified: event.target.checked, verified_date: old.verified_date || new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Manila" }) }))
                }
              />
              I checked this route in the field
            </label>
            {draft.verified && (
              <Field label="Checked on">
                <Input type="date" value={draft.verified_date} onChange={(event) => set("verified_date", event.target.value)} />
              </Field>
            )}
            <details>
              <summary className="cursor-pointer py-2 text-sm font-semibold">Operator, name, and notes</summary>
              <div className="mt-2 space-y-4">
                <Field label="Operator or cooperative">
                  <Input value={draft.operator} maxLength={80} onChange={(event) => set("operator", event.target.value)} />
                </Field>
                <Field label="Route name">
                  <Input value={draft.name} maxLength={120} placeholder={automaticName(named)} onChange={(event) => set("name", event.target.value)} />
                </Field>
                <Field label="Notes for commuters">
                  <Input value={draft.notes} maxLength={500} onChange={(event) => set("notes", event.target.value)} />
                </Field>
              </div>
            </details>
          </Group>

          <div className="border-t pt-5">
            {problems.length > 0 && (
              <div className="mb-4 text-sm">
                <p className="font-semibold">Before you can save:</p>
                <ul className="mt-1 list-disc space-y-0.5 pl-5">
                  {problems.map((problem) => (
                    <li key={problem}>{problem}</li>
                  ))}
                </ul>
              </div>
            )}
            {problems.length === 0 && !onWater && !drawing && !onRoad && (
              <p className="mb-3 text-sm text-warn">There is no road line, so the route will be drawn with straight links until you edit it again.</p>
            )}
            {error && <p className="mb-3 text-sm text-destructive">{error}</p>}
            <Button size="lg" className="w-full" disabled={problems.length > 0 || drawing || saving} onClick={() => void save()}>
              {saving && <Loader2 className="animate-spin" />}
              {draft.id ? "Save changes" : "Save route"}
            </Button>
          </div>
        </div>
      </div>
    </div>
  );
}
