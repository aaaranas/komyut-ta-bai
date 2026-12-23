import { requireContributor } from "@/server/access";
import { handle, json, readBody } from "@/server/http";
import { shareRide, stopSharing } from "@/server/traces";

/** Share the stop your vehicle is near ("I'm on this ride"). */
export async function POST(request: Request) {
  return handle(async () => {
    const contributor = await requireContributor(request);
    return json(await shareRide(await readBody(request), contributor));
  });
}

/** Stop sharing; the position disappears at once. */
export async function DELETE(request: Request) {
  return handle(async () => json(await stopSharing(await requireContributor(request))));
}
