import { requireLabAccess } from "@/server/access";
import { handle, json, readBody } from "@/server/http";
import { deleteRoute, routeMakerData, saveRoute } from "@/server/route-maker";
import { invalidateSnapshot } from "@/server/sensing";

const MAX_ROUTE_BYTES = 1024 * 1024;

/** The dataset the route maker works on. */
export async function GET(request: Request) {
  return handle(async () => {
    await requireLabAccess(request);
    return json(await routeMakerData());
  });
}

/** Save a new or changed route and put it in use. */
export async function POST(request: Request) {
  return handle(async () => {
    const actor = await requireLabAccess(request);
    const result = await saveRoute(await readBody(request, MAX_ROUTE_BYTES), actor);
    invalidateSnapshot();
    return json(result);
  });
}

/** Delete the route named by `?id=`. */
export async function DELETE(request: Request) {
  return handle(async () => {
    const actor = await requireLabAccess(request);
    const result = await deleteRoute(new URL(request.url).searchParams.get("id") ?? "", actor);
    invalidateSnapshot();
    return json(result);
  });
}
