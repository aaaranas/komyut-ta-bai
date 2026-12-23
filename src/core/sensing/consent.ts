/**
 * Consent model (Section 3.7.3). Route planning works with every switch off.
 * Raise CONSENT_VERSION whenever the consent text changes, so everyone is
 * asked again.
 */
export const CONSENT_VERSION = "2026-12-23";

export const CONSENT_CHOICES = ["reporting", "travel_times", "ride_sharing", "confirm_prompts", "notifications"] as const;
export type ConsentChoice = (typeof CONSENT_CHOICES)[number];

export type ConsentChoices = Record<ConsentChoice, boolean>;

export const ALL_OFF: ConsentChoices = {
  reporting: false,
  travel_times: false,
  ride_sharing: false,
  confirm_prompts: false,
  notifications: false,
};

export interface ConsentState {
  version: string;
  /** When the consent screen was accepted; null until then. */
  accepted_at: string | null;
  adult: boolean;
  choices: ConsentChoices;
}

export const NO_CONSENT: ConsentState = { version: CONSENT_VERSION, accepted_at: null, adult: false, choices: ALL_OFF };

/** Reads stored or submitted choices; anything not exactly `true` is off. */
export function parseChoices(raw: unknown): ConsentChoices {
  const given = (raw ?? {}) as Record<string, unknown>;
  return Object.fromEntries(CONSENT_CHOICES.map((key) => [key, given[key] === true])) as ConsentChoices;
}

export const consentIsCurrent = (state: ConsentState) =>
  state.accepted_at !== null && state.version === CONSENT_VERSION && state.adult;

/** The one gate every optional feature goes through. */
export const allows = (state: ConsentState, choice: ConsentChoice) => consentIsCurrent(state) && state.choices[choice];

/** Location is read only during an active trip, and only if something opted-in needs it. */
export const tripNeedsLocation = (state: ConsentState) =>
  allows(state, "travel_times") || allows(state, "ride_sharing") || allows(state, "confirm_prompts");
