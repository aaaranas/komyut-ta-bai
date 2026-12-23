import { audit } from "@/server/audit";
import { HttpError, newId } from "@/server/http";
import { store } from "@/server/store";
import { trimmed } from "@/server/validation";
import { MODES } from "@/core/transit/types";

/** An expression of interest in joining the study, or a route suggestion (a Tier 3 lead). */
export interface InterestSignup {
  id: string;
  created_at: string;
  name: string;
  email: string;
  usual_routes: string;
  modes: string[];
  phone: "android" | "iphone" | "other";
  rides_weekly: boolean;
  adult: boolean;
  route_suggestion: string;
}

/** The page collects contact details, so it stays closed until the ethics clearance allows recruitment. */
export const interestOpen = () => process.env.KOMYUT_INTEREST === "on";

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const MAX_SIGNUPS = 1000;

/** Removes one sign-up on request, or all of them when the study ends. */
export async function deleteInterest(id: string | null, actor: string) {
  const signups = await store.listDocuments<InterestSignup>("interest");
  const removed = id ? signups.filter((signup) => signup.id === id) : signups;
  if (id && removed.length === 0) throw new HttpError(404, "That sign-up no longer exists.");
  for (const signup of removed) await store.deleteDocument("interest", signup.id);
  await store.write((db) => audit(db, actor, "interest.delete", `${removed.length} sign-up(s)`));
  return { removed: removed.length };
}

export async function submitInterest(body: Record<string, unknown>) {
  if (!interestOpen()) throw new HttpError(403, "Sign-ups are not open yet.");
  if (trimmed(body.website, 200) !== "") return { received: true }; // filled only by bots
  const name = trimmed(body.name, 100);
  const email = trimmed(body.email, 200);
  if (!name) throw new HttpError(400, "Enter your name.");
  if (!EMAIL.test(email)) throw new HttpError(400, "Enter a valid email address.");
  if (body.adult !== true) throw new HttpError(400, "Only people aged 18 and over can join the study.");
  if (body.agrees_to_contact !== true) throw new HttpError(400, "Tick the box that lets the researcher contact you.");
  const existing = await store.listDocuments<InterestSignup>("interest");
  if (existing.length >= MAX_SIGNUPS) throw new HttpError(429, "Sign-ups are full. Thank you for your interest.");
  const previous = existing.find((signup) => signup.email.toLowerCase() === email.toLowerCase());
  const signup: InterestSignup = {
    id: previous?.id ?? newId("i"),
    created_at: new Date().toISOString(),
    name,
    email,
    usual_routes: trimmed(body.usual_routes, 500),
    modes: Array.isArray(body.modes) ? MODES.filter((mode) => (body.modes as unknown[]).includes(mode)) : [],
    phone: body.phone === "android" || body.phone === "iphone" ? body.phone : "other",
    rides_weekly: body.rides_weekly === true,
    adult: true,
    route_suggestion: trimmed(body.route_suggestion, 1000),
  };
  await store.putDocument("interest", signup.id, signup);
  return { received: true };
}
