import { Landmark } from "lucide-react";
import type { OfficialConnection } from "@/core/hazards/types";
import type { EventStatus } from "@/core/sensing/types";
import type { PublicEvent } from "@/core/snapshot";
import type { StopType } from "@/core/transit/types";
import { STATUS_CONFIG, STOP_TYPE_LABEL } from "@/lib/presentation";
import { cn } from "@/lib/utils";

/** Marks data loaded from a controlled replay scenario, never real reports. */
export function ReplayTag({ className }: { className?: string }) {
  return (
    <span className={cn("rounded border border-dashed border-input px-1 text-[0.6875rem] font-semibold text-muted-foreground", className)}>
      Replay
    </span>
  );
}

/**
 * Verified is filled, pending is dashed, official is outlined twice, so the
 * three can be told apart without color.
 */
const BADGE = {
  verified: "border-foreground bg-foreground text-background",
  pending: "border-dashed border-foreground bg-transparent text-foreground",
  official: "border-foreground bg-transparent text-foreground outline outline-1 outline-offset-1 outline-foreground",
  quiet: "border-transparent bg-muted text-muted-foreground",
} as const;

function Badge({ kind, title, Icon, children, className }: {
  kind: keyof typeof BADGE;
  title: string;
  Icon: React.ComponentType<{ className?: string }>;
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <span
      title={title}
      className={cn("inline-flex h-6 shrink-0 items-center gap-1 rounded-md border-[1.5px] px-1.5 text-xs font-semibold", BADGE[kind], className)}
    >
      <Icon className="size-3.5" />
      {children}
    </span>
  );
}

export function StatusLabel({ status, className }: { status: EventStatus | "withdrawn"; className?: string }) {
  const { label, description, Icon } = STATUS_CONFIG[status];
  const kind = status === "published" ? "verified" : status === "pending" ? "pending" : "quiet";
  return (
    <Badge kind={kind} title={description} Icon={Icon} className={className}>
      {label}
    </Badge>
  );
}

export function OfficialBadge({ connection, className }: { connection: OfficialConnection; className?: string }) {
  const label = connection === "live" ? "Official" : `Official (${connection})`;
  return (
    <Badge kind="official" title="From a government source, not from a commuter." Icon={Landmark} className={className}>
      {label}
    </Badge>
  );
}

/** Status and source of an event. Commuter reports never carry the official mark. */
export function EventBadges({ event }: { event: Pick<PublicEvent, "status" | "official" | "replay"> }) {
  return (
    <span className="inline-flex flex-wrap items-center gap-1.5">
      <StatusLabel status={event.status} />
      {event.official && <OfficialBadge connection={event.official.connection} />}
      {event.replay && <ReplayTag />}
    </span>
  );
}

/** Confidence as a thin bar; a design score, not a probability. */
export function ConfidenceBar({ value, className }: { value: number; className?: string }) {
  const percent = Math.round(value * 100);
  return (
    <span
      className={cn("inline-flex items-center gap-1.5 text-xs tabular-nums text-muted-foreground", className)}
      title="Confidence score, not a calibrated probability"
    >
      <span className="h-1 w-10 overflow-hidden rounded-full bg-muted" aria-hidden="true">
        <span className="block h-full origin-left bg-foreground transition-[width] duration-700" style={{ width: `${percent}%` }} />
      </span>
      {percent}%
    </span>
  );
}

/** "Terminal" or "Port" after a stop name; street stops get nothing. */
export function StopKind({ type }: { type: StopType }) {
  const label = STOP_TYPE_LABEL[type];
  if (!label) return null;
  return <span className="ml-1.5 text-xs font-normal text-muted-foreground">{label}</span>;
}

export function UnverifiedTag({ className }: { className?: string }) {
  return (
    <span
      className={cn("text-[0.6875rem] font-semibold text-warn", className)}
      title="Imported without a field check; stops, fares, and times are approximate."
    >
      Unverified
    </span>
  );
}

/** A weather forecast — not a verified report and not an official observation. */
export function ForecastTag({ className }: { className?: string }) {
  return (
    <span
      className={cn("rounded border border-forecast/50 px-1 text-[0.6875rem] font-semibold text-forecast", className)}
      title="A model forecast, not an observation. It can slow estimates slightly but never closes a road."
    >
      Forecast · Open-Meteo
    </span>
  );
}

/** Required CC BY 4.0 attribution wherever rainfall appears. */
export function OpenMeteoAttribution({ className }: { className?: string }) {
  return (
    <a
      href="https://open-meteo.com/"
      target="_blank"
      rel="noopener noreferrer"
      className={cn("text-xs text-muted-foreground underline underline-offset-4 hover:text-foreground", className)}
    >
      Weather data by Open-Meteo.com
    </a>
  );
}
