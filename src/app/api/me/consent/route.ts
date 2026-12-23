import { requireContributor } from "@/server/access";
import { saveConsent } from "@/server/consent";
import { handle, json, readBody } from "@/server/http";

/** Records the accepted consent version and the current switches. */
export async function PUT(request: Request) {
  return handle(async () => {
    const contributor = await requireContributor(request);
    return json(await saveConsent(await readBody(request), contributor));
  });
}
