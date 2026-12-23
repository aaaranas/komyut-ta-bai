import type { NextRequest } from "next/server";
import { datasetVersion } from "@/core/transit/catalog";
import { requireLabAccess } from "@/server/access";
import { exportLayers } from "@/server/dataset";
import { handle, HttpError } from "@/server/http";

/** The active dataset as a QGIS layer: ?layer=stops | routes. */
export async function GET(request: NextRequest) {
  return handle(async () => {
    await requireLabAccess(request);
    const layer = request.nextUrl.searchParams.get("layer");
    if (layer !== "stops" && layer !== "routes") throw new HttpError(400, "layer must be stops or routes.");
    return new Response(JSON.stringify(exportLayers()[layer]), {
      headers: {
        "content-type": "application/geo+json",
        "content-disposition": `attachment; filename="komyut-${layer}-${datasetVersion()}.geojson"`,
        "cache-control": "no-store",
      },
    });
  });
}
