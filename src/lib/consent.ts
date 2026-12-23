import {
  ALL_OFF,
  CONSENT_VERSION,
  NO_CONSENT,
  parseChoices,
  type ConsentChoice,
  type ConsentChoices,
  type ConsentState,
} from "@/core/sensing/consent";
import { persisted } from "@/lib/persisted";
import { STORAGE_KEYS } from "@/lib/storage";

/** The rider's own consent, kept on the phone and sent along with every contribution. */
const store = persisted<ConsentState>(STORAGE_KEYS.consent, NO_CONSENT, (raw) => {
  const given = raw as Partial<ConsentState>;
  if (typeof given?.accepted_at !== "string" || typeof given.version !== "string") return NO_CONSENT;
  return {
    version: given.version,
    accepted_at: given.accepted_at,
    adult: given.adult === true,
    choices: parseChoices(given.choices),
  };
});

export const readConsent = store.get;
export const useConsent = store.use;

/** Records that the current consent text was accepted, with the time. */
export function acceptConsent(choices: ConsentChoices): void {
  store.set({ version: CONSENT_VERSION, accepted_at: new Date().toISOString(), adult: true, choices });
}

export function setChoice(choice: ConsentChoice, on: boolean): void {
  store.set((current) => ({ ...current, choices: { ...current.choices, [choice]: on } }));
}

export function turnEverythingOff(): void {
  store.set((current) => ({ ...current, choices: ALL_OFF }));
}

export function forgetConsent(): void {
  store.set(NO_CONSENT);
}

/** Consent version the welcome screen was last answered for, whatever the answer was. */
const welcomed = persisted<string>(STORAGE_KEYS.welcomed, "", (raw) => (typeof raw === "string" ? raw : ""));
export const useWelcomed = () => welcomed.use() === CONSENT_VERSION;
export const setWelcomed = (done: boolean) => welcomed.set(done ? CONSENT_VERSION : "");
