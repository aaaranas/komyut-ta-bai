import { requireLabAccess } from "@/server/access";
import { handle, json, readBody } from "@/server/http";
import { importLabels } from "@/server/lab";

/** Label scripted test reports from a `ref,label,split` CSV. */
export async function POST(request: Request) {
  return handle(async () => {
    const actor = await requireLabAccess(request);
    return json(await importLabels(await readBody(request), actor));
  });
}
