import { authEnabled } from "@/auth";
import { datasetVersion } from "@/core/transit/catalog";
import { handle, json } from "@/server/http";
import { store } from "@/server/store";

/** Is the app up, can it reach its store, and is it configured for real use? Never includes secret values. */
export async function GET() {
  return handle(async () => {
    const storage = await store.storageMode();
    await store.read((db) => db.version);
    const warnings = [
      ...(authEnabled ? [] : ["Google sign-in is off; reports use a per-device identity."]),
      ...(process.env.KOMYUT_PSEUDONYM_SALT ? [] : ["KOMYUT_PSEUDONYM_SALT is not set."]),
      ...(storage === "postgres" ? [] : [`Reports are kept in ${storage} storage, not a database.`]),
      ...(process.env.KOMYUT_DEMO === "on" ? ["Scenario replays are allowed (KOMYUT_DEMO=on)."] : []),
    ];
    return json({ status: "ok", storage, dataset: datasetVersion(), ready_for_study: warnings.length === 0, warnings });
  });
}
