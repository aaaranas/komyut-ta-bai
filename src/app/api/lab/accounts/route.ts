import { requireLabAccess } from "@/server/access";
import { handle, json, readBody } from "@/server/http";
import { moderate, moderationOverview } from "@/server/moderation";

/** Review queue, suspensions, pilot testers, routes to re-check, and the audit log. */
export async function GET(request: Request) {
  return handle(async () => {
    await requireLabAccess(request);
    return json(await moderationOverview());
  });
}

/** Suspend, restore, dismiss, or set a pilot role. */
export async function POST(request: Request) {
  return handle(async () => {
    const actor = await requireLabAccess(request);
    return json(await moderate(await readBody(request), actor));
  });
}
