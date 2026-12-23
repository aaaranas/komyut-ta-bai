import { requireContributor } from "@/server/access";
import { handle, json } from "@/server/http";
import { exportContributor } from "@/server/reports";

/** Everything stored about you, as JSON. */
export async function GET(request: Request) {
  return handle(async () => json(await exportContributor(await requireContributor(request))));
}
