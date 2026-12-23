"use client";

import { ChevronRight, Download, Trash2 } from "lucide-react";
import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { signOutOfGoogle } from "@/app/actions/auth";
import { DevModeChip, SignInButton, SignOutButton } from "@/components/auth/Identity";
import { StatusLabel } from "@/components/common/badges";
import RoutePlate from "@/components/common/RoutePlate";
import { useConditions } from "@/components/providers/ConditionsProvider";
import { useIdentity } from "@/components/providers/IdentityProvider";
import { Button } from "@/components/ui/button";
import { Segmented } from "@/components/ui/segmented";
import { Sheet } from "@/components/ui/sheet";
import { Toggle } from "@/components/ui/toggle";
import { CONSENT_CHOICES, consentIsCurrent, type ConsentChoice } from "@/core/sensing/consent";
import { getRoute, getStop } from "@/core/transit/catalog";
import { formatAge, minutesBetween } from "@/core/transit/time";
import { useNow } from "@/hooks/useNow";
import { api, errorMessage, resetDeviceId, type ContributorSummary } from "@/lib/api";
import { setChoice, setWelcomed, turnEverythingOff, useConsent } from "@/lib/consent";
import { CONSENT_TEXT } from "@/lib/consent-text";
import { downloadBlob } from "@/lib/download";
import { askForNotifications } from "@/lib/notify";
import { CATEGORY_CONFIG } from "@/lib/presentation";
import { clearSavedTrips } from "@/lib/saved-trips";
import { setTextSize, textSize } from "@/lib/text-size";

const KIND_TEXT = { observation: "reported", confirmation: "confirmed", clearance: "marked as cleared" } as const;

const KEPT = [
  "Reports: the type, stop, ride, and time. If you attach your location, only your distance from the stop.",
  "Travel times: minutes between stops, worked out on your phone. Raw location points never leave it.",
  "Your account: scrambled codes made from your Google account and email, and a random nickname. Not your name or email itself.",
  "Consent: the version you accepted, when, and your switches.",
  "Everything is deleted within one year after the project's final defense, or as soon as you delete it.",
];

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="mt-9">
      <h2 className="text-lg font-bold">{title}</h2>
      {children}
    </section>
  );
}

export default function MeView({ interestOpen }: { interestOpen: boolean }) {
  const { canContribute } = useIdentity();
  const [summary, setSummary] = useState<ContributorSummary | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      setSummary(await api.me());
      setError(null);
    } catch (caught) {
      setError(errorMessage(caught, "Your reports couldn't be loaded."));
    }
  }, []);

  useEffect(() => {
    // The identity only exists in the browser.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    if (canContribute) void load();
  }, [canContribute, load]);

  return (
    <>
      <Account summary={summary} error={error} onChanged={load} />
      <Switches />
      <Section title="Text size">
        <TextSizePicker />
      </Section>
      {summary && canContribute && <Reports summary={summary} onChanged={load} />}
      <YourData onErased={() => setSummary(null)} />
      <nav aria-label="More" className="mt-9 divide-y border-y text-base">
        <MoreLink href="/about">About this project</MoreLink>
        <MoreLink href="/routes">Route list</MoreLink>
        {interestOpen && <MoreLink href="/interest">Join the study or suggest a route</MoreLink>}
        <ResearcherLink />
      </nav>
    </>
  );
}

function MoreLink({ href, children }: { href: string; children: React.ReactNode }) {
  return (
    <Link href={href} className="flex min-h-12 items-center justify-between gap-3">
      {children}
      <ChevronRight className="size-4 text-muted-foreground" aria-hidden="true" />
    </Link>
  );
}

function ResearcherLink() {
  const { identity } = useIdentity();
  return identity?.researcher || identity?.mode === "dev" ? <MoreLink href="/lab">Research console</MoreLink> : null;
}

function Account({
  summary,
  error,
  onChanged,
}: {
  summary: ContributorSummary | null;
  error: string | null;
  onChanged: () => Promise<void>;
}) {
  const { identity, canContribute, reload } = useIdentity();
  if (!identity) return <p className="mt-6 text-muted-foreground">Your account can&apos;t be loaded without a connection.</p>;
  if (!canContribute) {
    return (
      <div className="mt-6 rounded-xl border p-4">
        <p className="text-base font-semibold">You&apos;re not signed in</p>
        <p className="mb-3 mt-1 text-sm text-muted-foreground">
          Planning trips needs no account. Sign in only to report or confirm. Others see a random nickname, never your name.
        </p>
        <SignInButton />
      </div>
    );
  }

  const checked = summary ? summary.reputation.positive + summary.reputation.negative : 0;
  return (
    <div className="mt-6">
      <p className="text-sm text-muted-foreground">Your nickname</p>
      <p className="text-xl font-extrabold">{summary?.nickname ?? identity.nickname ?? "Given with your first report"}</p>
      {error && <p className="mt-1 text-sm text-destructive">{error}</p>}
      {summary && (
        <p className="mt-1 text-sm text-muted-foreground">
          Reliability {Math.round(summary.reputation.score * 100)}%.{" "}
          {checked === 0 ? "Everyone starts at 50%. It moves as other people confirm or contradict your reports." : "Based on how your past reports turned out."}
        </p>
      )}
      {summary?.suspended && <p className="mt-2 font-semibold text-destructive">Reporting is suspended while the researcher reviews this account.</p>}
      {summary?.tester && <p className="mt-2 text-sm font-semibold">You are a pilot tester. Your reports are for the study only.</p>}
      <div className="mt-3">
        {identity.mode === "google" ? (
          <SignOutButton redirectTo="/me" />
        ) : (
          <>
            <DevModeChip />
            <Button
              variant="outline"
              className="mt-2"
              onClick={() => {
                resetDeviceId();
                void Promise.all([onChanged(), reload()]);
              }}
            >
              Start a new pseudonym
            </Button>
          </>
        )}
      </div>
    </div>
  );
}

function Switches() {
  const consent = useConsent();
  const [blocked, setBlocked] = useState(false);
  const text = CONSENT_TEXT.en;

  const change = async (choice: ConsentChoice, on: boolean) => {
    if (choice === "notifications" && on && (await askForNotifications()) !== "granted") {
      setBlocked(true);
      return;
    }
    setChoice(choice, on);
  };

  return (
    <Section title="What you share">
      {!consentIsCurrent(consent) ? (
        <>
          <p className="mt-1 text-muted-foreground">Nothing. You haven&apos;t agreed to share anything, and trip planning works without it.</p>
          <Button size="lg" variant="outline" className="mt-3" onClick={() => setWelcomed(false)}>
            Read the terms and choose
          </Button>
        </>
      ) : (
        <>
          <p className="text-sm text-muted-foreground">
            Trip planning works with all of these off. You agreed on{" "}
            {new Date(consent.accepted_at!).toLocaleDateString("en-PH", { dateStyle: "long" })} (version {consent.version}).
          </p>
          <div className="mt-2 divide-y border-y">
            {CONSENT_CHOICES.map((choice) => (
              <Toggle
                key={choice}
                {...text.switches[choice]}
                checked={consent.choices[choice]}
                onChange={(on) => void change(choice, on)}
              />
            ))}
          </div>
          {blocked && <p className="mt-2 text-sm text-warn">Notifications are blocked for this site. Allow them in your browser settings first.</p>}
          <div className="mt-3 flex flex-wrap gap-2">
            <Button variant="outline" onClick={turnEverythingOff}>
              Turn everything off
            </Button>
            <Button variant="ghost" onClick={() => setWelcomed(false)}>
              Read the terms (English, Cebuano)
            </Button>
          </div>
        </>
      )}
    </Section>
  );
}

function TextSizePicker() {
  const size = textSize.use();
  return (
    <Segmented
      label="Text size"
      value={size}
      onChange={setTextSize}
      className="mt-2 flex w-full"
      options={[
        { value: "normal", label: "Normal" },
        { value: "large", label: "Large" },
        { value: "larger", label: "Larger" },
      ]}
    />
  );
}

function Reports({ summary, onChanged }: { summary: ContributorSummary; onChanged: () => Promise<void> }) {
  const now = useNow();
  const { refresh } = useConditions();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [all, setAll] = useState(false);

  const withdraw = async (id: string) => {
    setBusy(true);
    setError(null);
    try {
      await api.withdrawReport(id);
      await Promise.all([onChanged(), refresh()]);
    } catch (caught) {
      setError(errorMessage(caught, "It couldn't be withdrawn."));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Section title={`Your reports (${summary.reports.length})`}>
      <p className="text-sm text-muted-foreground">
        {summary.ride_segments} stop-to-stop travel time{summary.ride_segments === 1 ? "" : "s"} shared.
      </p>
      {error && <p className="mt-2 text-sm text-destructive">{error}</p>}
      <ul className="mt-2 divide-y">
        {(all ? summary.reports : summary.reports.slice(0, 5)).map(({ report, event_status }) => {
          const route = report.route_id ? getRoute(report.route_id) : undefined;
          return (
            <li key={report.id} className="flex items-start justify-between gap-3 py-3">
              <div className="min-w-0">
                <p className="text-base font-semibold">
                  {CATEGORY_CONFIG[report.category].label}
                  <span className="font-normal text-muted-foreground"> {KIND_TEXT[report.kind]}</span>
                  {route && <RoutePlate route={route} size="sm" className="ml-2 align-middle" />}
                </p>
                <p className="text-sm text-muted-foreground">
                  {getStop(report.stop_id)?.name ?? report.stop_id}, {formatAge(minutesBetween(report.submitted_at, now))}
                </p>
                <StatusLabel status={event_status} className="mt-1.5" />
              </div>
              {event_status !== "withdrawn" && (
                <Button variant="ghost" disabled={busy} onClick={() => void withdraw(report.id)}>
                  Withdraw
                </Button>
              )}
            </li>
          );
        })}
      </ul>
      {!all && summary.reports.length > 5 && (
        <Button variant="outline" onClick={() => setAll(true)}>
          Show all
        </Button>
      )}
    </Section>
  );
}

function YourData({ onErased }: { onErased: () => void }) {
  const { identity, canContribute, reload } = useIdentity();
  const { refresh } = useConditions();
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  const run = async (task: () => Promise<void>, fallback: string) => {
    setBusy(true);
    setMessage(null);
    try {
      await task();
    } catch (caught) {
      setMessage(errorMessage(caught, fallback));
    } finally {
      setBusy(false);
      setConfirming(false);
    }
  };

  return (
    <Section title="Your data">
      <ul className="mt-2 list-disc space-y-1.5 pl-5 text-sm text-muted-foreground">
        {KEPT.map((item) => (
          <li key={item}>{item}</li>
        ))}
      </ul>
      {canContribute && (
        <div className="mt-4 grid gap-2">
          <Button
            size="lg"
            variant="outline"
            disabled={busy}
            onClick={() => void run(async () => downloadBlob(await api.exportMe(), "komyut-my-data.json"), "Your data couldn't be downloaded.")}
          >
            <Download />
            Download my data
          </Button>
          <Button size="lg" variant="outline" className="text-destructive" disabled={busy} onClick={() => setConfirming(true)}>
            <Trash2 />
            Delete my data and account
          </Button>
        </div>
      )}
      {message && (
        <p className="mt-3 text-sm" role="status">
          {message}
        </p>
      )}
      {confirming && (
        <Sheet title="Delete everything?" onClose={() => setConfirming(false)}>
          <p className="mt-2 text-base">
            This removes your reports, travel times, nickname, and account from the server, and your saved trips from this phone.
            It can&apos;t be undone.
          </p>
          <div className="mt-5 grid gap-2">
            <Button
              size="lg"
              variant="destructive"
              disabled={busy}
              onClick={() =>
                void run(async () => {
                  await api.eraseMe();
                  turnEverythingOff();
                  clearSavedTrips();
                  onErased();
                  setMessage("Everything was deleted.");
                  await refresh();
                  if (identity?.mode === "google") await signOutOfGoogle("/me");
                  else {
                    resetDeviceId();
                    await reload();
                  }
                }, "Your data couldn't be deleted. Try again.")
              }
            >
              Delete everything
            </Button>
            <Button size="lg" variant="outline" disabled={busy} onClick={() => setConfirming(false)}>
              Keep my data
            </Button>
          </div>
        </Sheet>
      )}
    </Section>
  );
}
