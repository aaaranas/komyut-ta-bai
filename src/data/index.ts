import { cebuBrtStops } from "@/data/cebu-brt";
import { importedStops } from "@/data/imported-stops";
import { jeepneyStops } from "@/data/jeepney-stops";
import { myBusRouteStops } from "@/data/mybus";
import { myBusStops } from "@/data/mybus-stops";
import { routeGeometry, routes } from "@/data/routes";
import { curatedStops } from "@/data/stops";
import { transfers } from "@/data/transfers";
import type { RouteRecord, StopRecord, TransferRecord } from "@/data/schema";

/** The dataset shipped with the app. Imported stops keep their "cj-" ids. */
export const stopRecords: StopRecord[] = [...curatedStops, ...cebuBrtStops, ...myBusRouteStops, ...myBusStops, ...jeepneyStops, ...importedStops];

export const routeRecords: RouteRecord[] = routes;

export const transferRecords: TransferRecord[] = transfers;

export { routeGeometry };
