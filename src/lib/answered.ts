import { persisted } from "@/lib/persisted";
import { STORAGE_KEYS } from "@/lib/storage";

const MAX_KEPT = 200;

/** Events this rider already reported, answered, or skipped, so nobody is asked twice. */
const store = persisted<string[]>(STORAGE_KEYS.answeredEvents, [], (raw) =>
  Array.isArray(raw) ? raw.filter((id): id is string => typeof id === "string") : []
);

export const useAnsweredEvents = store.use;
export function markAnswered(eventId: string | null): void {
  if (eventId) store.set((ids) => (ids.includes(eventId) ? ids : [eventId, ...ids].slice(0, MAX_KEPT)));
}
