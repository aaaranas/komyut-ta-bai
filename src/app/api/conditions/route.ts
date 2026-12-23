import type { NextRequest } from "next/server";
import { requireLabAccess } from "@/server/access";
import { handle, HttpError, json } from "@/server/http";
import { buildSnapshot, currentSnapshot } from "@/server/sensing";
import { store } from "@/server/store";

/**
 * Published and pending events, travel times, shared rides, and hazard status.
 * `?at=` evaluates another instant for the research console.
 */
export async function GET(request: NextRequest) {
  return handle(async () => {
    const at = request.nextUrl.searchParams.get("at");
    if (!at) return json(await currentSnapshot());
    await requireLabAccess(request);
    const instant = new Date(at);
    if (Number.isNaN(instant.getTime())) throw new HttpError(400, "Invalid `at` timestamp.");
    const storage = await store.storageMode();
    return json(await store.read((db) => buildSnapshot(db, instant, storage)));
  });
}
