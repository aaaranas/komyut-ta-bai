import { isWithinCebu, type LatLng } from "@/core/transit/geo";
import { requireLabAccess } from "@/server/access";
import { handle, HttpError, json, readBody } from "@/server/http";
import { roadLine } from "@/server/road-router";
import { finite } from "@/server/validation";

const isPoint = (value: unknown): value is LatLng => {
  const point = value as Partial<LatLng> | null;
  return Boolean(point) && finite(point!.lat) && finite(point!.lng) && isWithinCebu({ lat: point!.lat, lng: point!.lng });
};

/** The road through a route's points. */
export async function POST(request: Request) {
  return handle(async () => {
    await requireLabAccess(request);
    const { points } = await readBody(request);
    if (!Array.isArray(points) || !points.every(isPoint)) throw new HttpError(400, "Every point must be in Cebu.");
    return json(await roadLine(points));
  });
}
