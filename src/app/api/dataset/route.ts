import type { NextRequest } from "next/server";
import { activeDataset } from "@/core/transit/catalog";
import { handle, json } from "@/server/http";

/** The active dataset snapshot; `?have=<version>` returns only the version when it already matches. */
export async function GET(request: NextRequest) {
  return handle(async () => {
    const dataset = activeDataset();
    const current = request.nextUrl.searchParams.get("have") === dataset.version;
    return json({ version: dataset.version, dataset: current ? null : dataset });
  });
}
