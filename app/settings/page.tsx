import { requirePageRole } from "@/lib/auth/roles";
import { Card, PageHeader } from "@/components/ui";
import DeleteData from "./DeleteData";

export default async function SettingsPage() {
  const { user, profile } = await requirePageRole(["complainant"]);
  return (
    <div className="mx-auto max-w-2xl space-y-5">
      <PageHeader title="Settings" />
      <Card className="text-sm">
        <p><span className="text-muted">Name:</span> {profile.full_name}</p>
        <p><span className="text-muted">Email:</span> {user.email}</p>
        <p><span className="text-muted">Language:</span> {profile.preferred_language === "sw" ? "Kiswahili" : "English"}</p>
        <p><span className="text-muted">Consent version:</span> {profile.consent_version ?? "not recorded"}</p>
      </Card>
      <DeleteData />
    </div>
  );
}
