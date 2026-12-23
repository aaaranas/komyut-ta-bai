import { requireContributor } from "@/server/access";
import { handle, json, readBody } from "@/server/http";
import { flagEvent } from "@/server/reports";

/** Flag an alert as false or harmful for the researcher to review. */
export async function POST(request: Request, ctx: RouteContext<"/api/events/[id]/flag">) {
  return handle(async () => {
    const contributor = await requireContributor(request);
    const { id } = await ctx.params;
    return json(await flagEvent(id, await readBody(request), contributor), 201);
  });
}
