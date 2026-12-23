import { newId } from "@/server/http";
import type { Database } from "@/server/store";

/** Records an administrator action. Call inside the write that performs it. */
export function audit(db: Database, actor: string, action: string, detail: string): void {
  db.audit.push({ id: newId("a"), at: new Date().toISOString(), actor, action, detail: detail.slice(0, 500) });
}
