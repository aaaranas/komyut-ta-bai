import type { LatLng } from "@/core/transit/geo";

const PAIR = String.raw`(-?\d{1,3}(?:\.\d+)?)\s*(?:,|%2C)\s*(?:\+|%20|\s)*(-?\d{1,3}(?:\.\d+)?)`;
/** Best first: a link can hold both the place itself and only the middle of the view. */
const PATTERNS = [
  /!3d(-?\d+(?:\.\d+)?)!4d(-?\d+(?:\.\d+)?)/,
  new RegExp(String.raw`[?&](?:q|query|ll|destination)=(?:loc:)?${PAIR}`),
  new RegExp(`/(?:search|place)/${PAIR}`),
  new RegExp(`@${PAIR}`),
  new RegExp(String.raw`^\s*\(?${PAIR}\)?\s*$`),
];

/** Reads "10.2968, 123.8936" or a full map link. Null when it holds no position (short links don't). */
export function readCoordinates(text: string): LatLng | null {
  for (const pattern of PATTERNS) {
    const match = pattern.exec(text);
    if (!match) continue;
    const [lat, lng] = [Number(match[1]), Number(match[2])];
    if (Math.abs(lat) <= 90 && Math.abs(lng) <= 180) return { lat, lng };
  }
  return null;
}

/** Opens a map site with a pin at the position. */
export const googleMapsUrl = ({ lat, lng }: LatLng): string =>
  `https://www.google.com/maps/search/?api=1&query=${lat.toFixed(6)}%2C${lng.toFixed(6)}`;
