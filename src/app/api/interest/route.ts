import { handle, json, readBody } from "@/server/http";
import { submitInterest } from "@/server/interest";

/** Expression of interest in the study; closed unless KOMYUT_INTEREST=on. */
export async function POST(request: Request) {
  return handle(async () => json(await submitInterest(await readBody(request)), 201));
}
