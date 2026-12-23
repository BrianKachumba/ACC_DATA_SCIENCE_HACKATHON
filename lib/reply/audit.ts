import "server-only";
import { createAdminClient } from "@/lib/db/admin";

/** Audit entry from a server page (no Request object for the IP hash). */
export async function writeAuditFromPage(actorId: string, action: string, complaintId: string) {
  await createAdminClient().from("audit_log").insert({ actor_id: actorId, action, object_type: "complaint", object_id: complaintId } as never);
}
