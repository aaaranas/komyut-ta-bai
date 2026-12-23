"use client";

import { useState, useSyncExternalStore } from "react";
import { Button } from "@/components/ui/button";
import { Segmented } from "@/components/ui/segmented";
import { Sheet } from "@/components/ui/sheet";
import { Toggle } from "@/components/ui/toggle";
import { ALL_OFF, CONSENT_CHOICES, consentIsCurrent } from "@/core/sensing/consent";
import { acceptConsent, forgetConsent, setWelcomed, useConsent, useWelcomed } from "@/lib/consent";
import { CONSENT_TEXT, type Language } from "@/lib/consent-text";
import { askForNotifications } from "@/lib/notify";

const noop = () => () => {};

/** Consent on first launch, and again whenever the consent text changes. */
export default function WelcomeSheet() {
  const welcomed = useWelcomed();
  const hydrated = useSyncExternalStore(noop, () => true, () => false);
  if (!hydrated || welcomed) return null;
  return <ConsentSheet />;
}

function ConsentSheet() {
  const consent = useConsent();
  const [language, setLanguage] = useState<Language>("en");
  const [choices, setChoices] = useState(consentIsCurrent(consent) ? consent.choices : ALL_OFF);
  const [adult, setAdult] = useState(consentIsCurrent(consent));
  const text = CONSENT_TEXT[language];

  return (
    <Sheet title={text.title}>
      <div lang={language}>
        <Segmented
          label="Language / Pinulongan"
          value={language}
          onChange={setLanguage}
          className="mt-3 flex w-full"
          options={[
            { value: "en", label: "English" },
            { value: "ceb", label: "Cebuano" },
          ]}
        />
        <p className="mt-4 text-base leading-relaxed">{text.intro}</p>

        <dl className="mt-4 space-y-3 text-sm">
          {text.points.map((point) => (
            <div key={point.heading}>
              <dt className="font-semibold">{point.heading}</dt>
              <dd className="text-muted-foreground">{point.body}</dd>
            </div>
          ))}
        </dl>

        <h3 className="mt-6 text-base font-bold">{text.switchesHeading}</h3>
        <p className="text-sm text-muted-foreground">{text.switchesNote}</p>
        <div className="mt-2 divide-y border-y">
          {CONSENT_CHOICES.map((choice) => (
            <Toggle
              key={choice}
              {...text.switches[choice]}
              checked={choices[choice]}
              onChange={(on) => setChoices((current) => ({ ...current, [choice]: on }))}
            />
          ))}
        </div>

        <label className="mt-4 flex min-h-12 cursor-pointer items-start gap-3 text-base">
          <input
            type="checkbox"
            checked={adult}
            onChange={(event) => setAdult(event.target.checked)}
            className="mt-0.5 size-6 shrink-0 accent-[var(--foreground)]"
          />
          {text.adult}
        </label>

        <Button
          size="lg"
          className="mt-4 h-auto min-h-12 w-full whitespace-normal py-3"
          disabled={!adult}
          onClick={() => {
            acceptConsent(choices);
            if (choices.notifications) void askForNotifications();
            setWelcomed(true);
          }}
        >
          {text.accept}
        </Button>
        {!adult && <p className="mt-2 text-center text-sm text-muted-foreground">{text.adultHint}</p>}
        <Button
          size="lg"
          variant="outline"
          className="mt-2 h-auto min-h-12 w-full whitespace-normal py-3"
          onClick={() => {
            forgetConsent();
            setWelcomed(true);
          }}
        >
          {text.decline}
        </Button>
      </div>
    </Sheet>
  );
}
