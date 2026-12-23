import { requireLabAccess } from "@/server/access";
import { changeDataset, listDatasets, uploadDataset } from "@/server/dataset";
import { handle, json, readBody } from "@/server/http";
import { invalidateSnapshot } from "@/server/sensing";

const MAX_UPLOAD_BYTES = 4 * 1024 * 1024;

/** The active dataset's coverage and every stored snapshot. */
export async function GET(request: Request) {
  return handle(async () => {
    await requireLabAccess(request);
    return json(await listDatasets());
  });
}

/** Check QGIS layers and store them as a snapshot. `dry_run` only checks. */
export async function POST(request: Request) {
  return handle(async () => {
    const actor = await requireLabAccess(request);
    return json(await uploadDataset(await readBody(request, MAX_UPLOAD_BYTES), actor));
  });
}

/** Activate, freeze, unfreeze, or delete a snapshot. */
export async function PATCH(request: Request) {
  return handle(async () => {
    const actor = await requireLabAccess(request);
    const result = await changeDataset(await readBody(request), actor);
    invalidateSnapshot();
    return json(result);
  });
}
