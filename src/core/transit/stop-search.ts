import type { Stop, StopType } from "@/core/transit/types";

const HUBS: readonly StopType[] = ["terminal", "port"];

const plain = (text: string) =>
  text
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase();

/**
 * Stops whose name and town contain every word typed, in any order and
 * without needing accents. Terminals and ports come first, then by name.
 */
export function searchStops(stops: readonly Stop[], query: string, isServed: (stopId: string) => boolean): Stop[] {
  const words = plain(query).split(/[^a-z0-9]+/).filter(Boolean);
  const rank = (stop: Stop) => (isServed(stop.id) ? 0 : 2) + (HUBS.includes(stop.type) ? 0 : 1);
  return stops
    .filter((stop) => {
      const text = plain(`${stop.name} ${stop.municipality}`);
      return words.every((word) => text.includes(word));
    })
    .sort((a, b) => rank(a) - rank(b) || a.name.localeCompare(b.name));
}
