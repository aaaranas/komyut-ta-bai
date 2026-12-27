import type { Mode, Route } from "@/core/transit/types";

/** Plate text for routes without a code of their own. */
export const MODE_SHORT: Record<Mode, string> = {
  jeepney: "PUJ",
  mjeepney: "e-PUJ",
  mybus: "MyBus",
  cbrt: "CBRT",
  bus: "Bus",
  vhire: "V-hire",
  ferry: "Ferry",
};

export const MODE_NAME: Record<Mode, string> = {
  jeepney: "Jeepney",
  mjeepney: "Modern jeepney",
  mybus: "MyBus",
  cbrt: "Cebu BRT",
  bus: "Provincial bus",
  vhire: "V-hire",
  ferry: "Ferry",
};

/** The code a commuter would look for on the vehicle, e.g. "01K", "R1", "Ceres". */
export function routeCode(route: Route): string {
  if (route.code) return route.code;
  const jeepney = /^Jeepney (\w+)/.exec(route.name);
  if (jeepney && /\d/.test(jeepney[1])) return jeepney[1].toUpperCase();
  const mybus = /^MyBus Route (\d+[A-Z]?)/.exec(route.name);
  if (mybus) return `R${mybus[1]}`;
  if (route.name.startsWith("MyBus Free Ride")) return "Free";
  if (route.name.startsWith("e-Jeepney")) return "e-Jeep";
  if (route.name.startsWith("Beep")) return "Beep";
  if (route.operator.startsWith("Ceres")) return "Ceres";
  return MODE_SHORT[route.mode];
}

/** The route's name without the code already shown on its plate. */
export function routeTitle(route: Route): string {
  if (route.code) {
    const mark = `${route.code} · `;
    const at = route.name.indexOf(mark);
    return at === -1 ? route.name : route.name.slice(at + mark.length);
  }
  return route.name
    .replace(/^Jeepney \w+\s*(·\s*)?/, "")
    .replace(/^MyBus (Route \d+[A-Z]?|Free Ride)\s*·\s*/, "")
    .replace(/^e-Jeepney\s*·\s*/, "")
    .replace(/^(Ceres Bus|V-hire|Beep)\s+/, "")
    .replace(/\s+Ferry$/, "")
    .trim();
}
