export interface Fix {
  lat: number;
  lng: number;
  accuracy_m: number;
}

/** One location fix, or null when unavailable, denied, or too slow. */
export function currentLocation(timeoutMs = 8_000): Promise<Fix | null> {
  if (typeof navigator === "undefined" || !("geolocation" in navigator)) return Promise.resolve(null);
  return new Promise((resolve) => {
    navigator.geolocation.getCurrentPosition(
      (position) =>
        resolve({
          lat: position.coords.latitude,
          lng: position.coords.longitude,
          accuracy_m: position.coords.accuracy,
        }),
      () => resolve(null),
      { timeout: timeoutMs, maximumAge: 60_000, enableHighAccuracy: true }
    );
  });
}

/** Follows the phone until the returned function is called. `blocked` is told whether permission was refused. */
export function watchLocation(onFix: (fix: Fix, at: number) => void, onError: (blocked: boolean) => void): () => void {
  if (!("geolocation" in navigator)) {
    queueMicrotask(() => onError(true));
    return () => {};
  }
  const watch = navigator.geolocation.watchPosition(
    ({ timestamp, coords }) => onFix({ lat: coords.latitude, lng: coords.longitude, accuracy_m: coords.accuracy }, timestamp),
    (error) => onError(error.code === error.PERMISSION_DENIED),
    { enableHighAccuracy: true, maximumAge: 5_000, timeout: 30_000 }
  );
  return () => navigator.geolocation.clearWatch(watch);
}

const METRES_PER_DEGREE = 111_195;

/** A closed [lng, lat] ring around a fix, as wide as its accuracy. */
export function accuracyRing({ lat, lng, accuracy_m }: Fix, points = 48): [number, number][] {
  const dLat = accuracy_m / METRES_PER_DEGREE;
  const dLng = dLat / Math.cos((lat * Math.PI) / 180);
  return Array.from({ length: points + 1 }, (_, i) => {
    const angle = ((i % points) / points) * 2 * Math.PI;
    return [lng + dLng * Math.cos(angle), lat + dLat * Math.sin(angle)];
  });
}
