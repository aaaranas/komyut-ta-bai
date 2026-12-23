import { persisted } from "@/lib/persisted";
import { STORAGE_KEYS } from "@/lib/storage";

export interface SavedTrip {
  fromId: string;
  toId: string;
  fromName: string;
  toName: string;
}

const MAX_SAVED = 10;
const same = (a: Pick<SavedTrip, "fromId" | "toId">, b: Pick<SavedTrip, "fromId" | "toId">) =>
  a.fromId === b.fromId && a.toId === b.toId;

/** Trips the rider saved, kept on this phone only and watched for alerts. */
const store = persisted<SavedTrip[]>(STORAGE_KEYS.savedTrips, [], (raw) => (Array.isArray(raw) ? (raw as SavedTrip[]) : []));

export const useSavedTrips = store.use;
export const isSaved = (trips: SavedTrip[], trip: Pick<SavedTrip, "fromId" | "toId">) => trips.some((t) => same(t, trip));

export function toggleSaved(trip: SavedTrip): void {
  store.set((trips) => (isSaved(trips, trip) ? trips.filter((t) => !same(t, trip)) : [trip, ...trips].slice(0, MAX_SAVED)));
}

export const clearSavedTrips = () => store.set([]);
