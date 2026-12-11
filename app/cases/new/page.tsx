import { requirePageRole } from "@/lib/auth/roles";
import IntakeForm from "./IntakeForm";

export default async function NewCasePage() {
  const { user, profile } = await requirePageRole(["complainant"]);
  // Email verification before the first case (Spec 9.2).
  if (!user.email_confirmed_at) {
    return <p className="rounded-lg bg-warn-soft p-4 text-sm text-warn">Please verify your email address before starting a case. Check your inbox for the link.</p>;
  }
  return <IntakeForm defaultLanguage={profile.preferred_language} />;
}
