import { handle, json } from "@/server/http";
import { currentSnapshot } from "@/server/sensing";

/** Hazard source connection status and active official notices. */
export async function GET() {
  return handle(async () => {
    const { hazards, weather } = await currentSnapshot();
    return json({ ...hazards, weather });
  });
}
