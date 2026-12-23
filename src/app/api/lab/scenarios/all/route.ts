import { requireLabAccess } from "@/server/access";
import { handle, json } from "@/server/http";
import { loadAllScenarios } from "@/server/lab";

/** Reload every controlled replay scenario. */
export async function POST(request: Request) {
  return handle(async () => json(await loadAllScenarios(await requireLabAccess(request)), 201));
}
