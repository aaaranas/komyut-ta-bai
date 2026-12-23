"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Choice } from "@/components/ui/choice";
import { Input } from "@/components/ui/input";
import type { Mode } from "@/core/transit/types";
import { api, errorMessage } from "@/lib/api";
import { MODE_CONFIG, MODE_ORDER } from "@/lib/presentation";

const PHONES = { android: "Android", iphone: "iPhone", other: "Other" } as const;
type Phone = keyof typeof PHONES;
const area = "mt-1.5 w-full rounded-lg border border-input bg-background px-3 py-2.5 text-base";

function Check({ checked, onChange, children }: { checked: boolean; onChange: (on: boolean) => void; children: React.ReactNode }) {
  return (
    <label className="flex min-h-12 cursor-pointer items-start gap-3 text-base">
      <input
        type="checkbox"
        checked={checked}
        onChange={(event) => onChange(event.target.checked)}
        className="mt-0.5 size-6 shrink-0 accent-[var(--foreground)]"
      />
      {children}
    </label>
  );
}

/** Asks only what screening needs. Sign-ups are stored apart from study data. */
export default function InterestForm() {
  const [form, setForm] = useState({ name: "", email: "", usual_routes: "", route_suggestion: "", website: "" });
  const [modes, setModes] = useState<Mode[]>([]);
  const [phone, setPhone] = useState<Phone>("android");
  const [weekly, setWeekly] = useState(false);
  const [adult, setAdult] = useState(false);
  const [contact, setContact] = useState(false);
  const [state, setState] = useState<"idle" | "busy" | "sent">("idle");
  const [error, setError] = useState<string | null>(null);
  const field = (key: keyof typeof form) => ({
    value: form[key],
    onChange: (event: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) =>
      setForm((current) => ({ ...current, [key]: event.target.value })),
  });

  if (state === "sent") {
    return (
      <div className="mt-6 rounded-lg border p-4" role="status">
        <p className="text-lg font-bold">Salamat, bai!</p>
        <p className="mt-1">The researcher will email you. Signing up doesn&apos;t enroll you: you decide after reading the consent form.</p>
      </div>
    );
  }

  return (
    <form
      className="mt-6 space-y-5"
      onSubmit={async (event) => {
        event.preventDefault();
        setState("busy");
        setError(null);
        try {
          await api.submitInterest({ ...form, modes, phone, rides_weekly: weekly, adult, agrees_to_contact: contact });
          setState("sent");
        } catch (caught) {
          setError(errorMessage(caught, "It couldn't be sent."));
          setState("idle");
        }
      }}
    >
      <label className="block font-medium">
        Name
        <Input required autoComplete="name" maxLength={100} className="mt-1.5 h-12" {...field("name")} />
      </label>
      <label className="block font-medium">
        Email
        <Input required type="email" autoComplete="email" maxLength={200} className="mt-1.5 h-12" {...field("email")} />
      </label>
      <label className="block font-medium">
        Routes you usually take
        <textarea rows={2} maxLength={500} className={area} {...field("usual_routes")} />
      </label>
      <fieldset>
        <legend className="font-medium">What you ride</legend>
        <div className="mt-2 flex flex-wrap gap-2">
          {MODE_ORDER.map((mode) => (
            <Choice
              key={mode}
              selected={modes.includes(mode)}
              onClick={() => setModes((now) => (now.includes(mode) ? now.filter((m) => m !== mode) : [...now, mode]))}
            >
              {MODE_CONFIG[mode].label}
            </Choice>
          ))}
        </div>
      </fieldset>
      <fieldset>
        <legend className="font-medium">Your phone</legend>
        <div className="mt-2 flex flex-wrap gap-2">
          {(Object.keys(PHONES) as Phone[]).map((key) => (
            <Choice key={key} selected={phone === key} onClick={() => setPhone(key)}>
              {PHONES[key]}
            </Choice>
          ))}
        </div>
      </fieldset>
      <label className="block font-medium">
        Know a route we should add? (optional)
        <textarea rows={3} maxLength={1000} className={area} {...field("route_suggestion")} />
      </label>
      <label className="absolute left-[-9999px]" aria-hidden="true">
        Website
        <input tabIndex={-1} autoComplete="off" {...field("website")} />
      </label>
      <div>
        <Check checked={weekly} onChange={setWeekly}>
          I ride public transit in Metro Cebu at least once a week.
        </Check>
        <Check checked={adult} onChange={setAdult}>
          I am 18 or older.
        </Check>
        <Check checked={contact} onChange={setContact}>
          I agree to be contacted by email about this study.
        </Check>
      </div>
      <p className="text-sm text-muted-foreground">
        Used only to invite you. It is kept apart from study data, never analyzed, and deleted when you ask or when the study
        ends.
      </p>
      <Button type="submit" size="lg" className="w-full" disabled={state === "busy" || !adult || !contact}>
        {state === "busy" ? "Sending" : "Send"}
      </Button>
      {error && (
        <p className="text-destructive" role="alert">
          {error}
        </p>
      )}
    </form>
  );
}
