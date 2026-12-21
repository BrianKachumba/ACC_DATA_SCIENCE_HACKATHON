// Officer intake: register a complaint the ACC received by email, letter, walk-in or phone.
import { requirePageRole } from "@/lib/auth/roles";
import { ACC_CONFIG } from "@/lib/config/acc";
import IntakeWorkbench from "./IntakeWorkbench";

export default async function NewIntakePage() {
  const { profile } = await requirePageRole(["officer", "supervisor"]);
  const today = new Date().toLocaleDateString("en-CA", { timeZone: "Africa/Nairobi" });
  return <IntakeWorkbench officerName={profile.full_name ?? null} today={today} categories={ACC_CONFIG.categories} />;
}
