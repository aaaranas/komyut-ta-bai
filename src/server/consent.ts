import { CONSENT_VERSION, allows, parseChoices, type ConsentChoice, type ConsentState } from "@/core/sensing/consent";
import { HttpError } from "@/server/http";
import { store, type Database } from "@/server/store";

/** Reads the consent a client sends along with every contribution. */
export function parseConsent(raw: unknown): ConsentState {
  const given = (raw ?? {}) as Record<string, unknown>;
  return {
    version: typeof given.version === "string" ? given.version : "",
    accepted_at: typeof given.accepted_at === "string" ? given.accepted_at : null,
    adult: given.adult === true,
    choices: parseChoices(given.choices),
  };
}

/** Refuses a contribution unless its switch is on under the current consent text. */
export function requireConsent(raw: unknown, choice: ConsentChoice): ConsentState {
  const state = parseConsent(raw);
  if (!allows(state, choice)) throw new HttpError(403, "Turn this on in Profile & privacy first.");
  return state;
}

/** Keeps the accepted version, the server time it was first accepted, and the current switches. */
export function recordConsent(db: Database, contributor: string, state: ConsentState): void {
  const id = `${contributor}:${state.version}`;
  const now = new Date().toISOString();
  const existing = db.consents.find((record) => record.id === id);
  if (!existing) {
    db.consents.push({
      id,
      contributor,
      version: state.version,
      accepted_at: now,
      updated_at: now,
      adult: state.adult,
      choices: state.choices,
    });
  } else if (JSON.stringify(existing.choices) !== JSON.stringify(state.choices)) {
    existing.choices = state.choices;
    existing.updated_at = now;
  }
}

export async function saveConsent(body: Record<string, unknown>, contributor: string) {
  const state = parseConsent(body);
  if (state.version !== CONSENT_VERSION || state.accepted_at === null || !state.adult) {
    throw new HttpError(400, "Accept the current consent text first.");
  }
  await store.write((db) => recordConsent(db, contributor, state));
  return { version: state.version, choices: state.choices };
}
