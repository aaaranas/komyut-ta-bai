"use client";

import { Pause, Play } from "lucide-react";
import { useEffect, useImperativeHandle, useRef, useState, useSyncExternalStore, type Ref } from "react";
import type { JeepneyScene } from "@/components/scene/create-scene";
import { useMediaQuery } from "@/hooks/useMediaQuery";
import { dayPhase, type DayPhase } from "@/lib/day-phase";
import { readString, STORAGE_KEYS, writeString } from "@/lib/storage";
import { cn } from "@/lib/utils";

export interface StageHandle {
  /** Plays the departure when the scene is running; resolves at once when it isn't. */
  leave: () => Promise<void>;
}

const NAME = "Komyut ta Bai";
const never = () => () => {};
/** Radians the view turns for each pixel dragged. */
const TURN = 0.004;

const savesData = () => (navigator as Navigator & { connection?: { saveData?: boolean } }).connection?.saveData === true;

/**
 * A jeepney on a Cebu street, lit for the hour, with the chosen destination on
 * its signboard. Decoration only: a still picture stands in until the scene
 * has drawn, and stays when the phone is slow, saving data, or set to reduce
 * motion.
 */
export default function JeepneyStage({ sign, ref, className }: { sign: string | null; ref?: Ref<StageHandle>; className?: string }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const scene = useRef<JeepneyScene | null>(null);
  const label = useRef(sign ?? NAME);
  const drag = useRef<{ from: number; turned: number } | null>(null);
  const turned = useRef(0);
  const phase = useSyncExternalStore<DayPhase | null>(never, () => dayPhase(new Date()), () => null);
  const reduced = useMediaQuery("(prefers-reduced-motion: reduce)");
  const [state, setState] = useState<"still" | "running" | "gaveUp">("still");
  const [paused, setPaused] = useState(false);

  useImperativeHandle(ref, () => ({ leave: () => scene.current?.leave() ?? Promise.resolve() }), []);

  useEffect(() => {
    label.current = sign ?? NAME;
    scene.current?.setSign(label.current);
  }, [sign]);

  useEffect(() => {
    const target = canvas.current;
    if (!target || !phase || reduced || savesData()) return;
    let cancelled = false;
    let visible = true;
    let stopped = readString(STORAGE_KEYS.scenePaused) === "1";
    const update = () => scene.current?.setRunning(visible && !stopped && document.visibilityState === "visible");
    const watcher = new IntersectionObserver(([entry]) => {
      visible = entry.isIntersecting;
      update();
    });
    const sizer = new ResizeObserver(() => scene.current?.resize());
    const giveUp = () => {
      scene.current?.setRunning(false);
      if (!cancelled) setState("gaveUp");
    };
    const onPause = () => {
      stopped = readString(STORAGE_KEYS.scenePaused) === "1";
      setPaused(stopped);
      update();
    };

    const start = async () => {
      const family = getComputedStyle(target).fontFamily;
      const [{ createJeepneyScene }] = await Promise.all([
        import(/* webpackChunkName: "street-scene" */ "@/components/scene/create-scene"),
        document.fonts.load(`100px ${family}`).catch(() => null),
      ]);
      if (cancelled) return;
      try {
        scene.current = createJeepneyScene(target, {
          phase,
          family,
          sign: label.current,
          onReady: () => !cancelled && setState("running"),
          onGiveUp: giveUp,
        });
      } catch {
        // No graphics hardware to draw with; the picture stays.
        return;
      }
      watcher.observe(target);
      sizer.observe(target);
      document.addEventListener("visibilitychange", update);
      target.addEventListener("webglcontextlost", giveUp);
      window.addEventListener(PAUSE_EVENT, onPause);
      onPause();
    };
    // The search form comes first; the scene loads a moment later.
    const timer = setTimeout(() => void start().catch(() => {}), 300);

    return () => {
      cancelled = true;
      clearTimeout(timer);
      watcher.disconnect();
      sizer.disconnect();
      document.removeEventListener("visibilitychange", update);
      target.removeEventListener("webglcontextlost", giveUp);
      window.removeEventListener(PAUSE_EVENT, onPause);
      scene.current?.dispose();
      scene.current = null;
    };
  }, [phase, reduced]);

  const running = state === "running" && !reduced;
  return (
    <div
      className={cn("relative touch-pan-y select-none overflow-hidden bg-[#33406a]", running && "cursor-grab active:cursor-grabbing", className)}
      onPointerDown={(event) => {
        drag.current = { from: event.clientX, turned: turned.current };
      }}
      onPointerMove={(event) => {
        if (!drag.current || event.buttons === 0) return;
        turned.current = Math.max(-0.55, Math.min(0.6, drag.current.turned + (event.clientX - drag.current.from) * TURN));
        scene.current?.turn(turned.current);
      }}
      onPointerUp={() => (drag.current = null)}
      onPointerCancel={() => (drag.current = null)}
    >
      {phase && (
        <picture>
          <source media="(min-width: 768px)" srcSet={`/scene/${phase}-wide.webp`} />
          {/* A plain img: next/image has no art direction, and the optimizer is off. */}
          <img src={`/scene/${phase}-phone.webp`} alt="" draggable={false} className="absolute inset-0 size-full object-cover" />
        </picture>
      )}
      <canvas
        ref={canvas}
        aria-hidden="true"
        className={cn("absolute inset-0 size-full font-sign transition-opacity duration-500", running ? "opacity-100" : "opacity-0")}
      />
      {running && (
        <button
          type="button"
          aria-label={paused ? "Play the street scene" : "Pause the street scene"}
          onPointerDown={(event) => event.stopPropagation()}
          onClick={() => {
            writeString(STORAGE_KEYS.scenePaused, paused ? null : "1");
            window.dispatchEvent(new Event(PAUSE_EVENT));
          }}
          className="absolute right-2 top-2 grid size-11 place-items-center rounded-full bg-black/45 text-white hover:bg-black/65"
        >
          {paused ? <Play className="size-4" /> : <Pause className="size-4" />}
        </button>
      )}
    </div>
  );
}

const PAUSE_EVENT = "komyut:scene-pause";
