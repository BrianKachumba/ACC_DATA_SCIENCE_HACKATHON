// The text a complaint is compared on: wording only, never names or contact details.
import type { ComplaintPack } from "@/lib/ai/schemas";
import { redact } from "@/lib/ai/safety";

export function complaintEmbeddingText(pack: Partial<ComplaintPack> | null | undefined): string {
  if (!pack) return "";
  const parts = [
    pack.suggested_category ? `Category: ${pack.suggested_category}.` : "",
    pack.case_type ? `Matter: ${pack.case_type}.` : "",
    pack.issues_raised?.length ? `Issues: ${pack.issues_raised.join(" ")}` : "",
    pack.chronology?.length ? `What happened: ${pack.chronology.map((c) => c.fact).join(" ")}` : "",
    pack.outcome_sought ? `Outcome sought: ${pack.outcome_sought}` : "",
  ];
  let text = parts.filter(Boolean).join("\n");
  // Remove people's names that appear in the pack (complainant and advocate), then contact details.
  for (const name of [pack.complainant_details?.name, pack.advocate_details?.name, pack.advocate_details?.firm]) {
    if (name && name.trim().length > 2) {
      for (const n of [name.trim(), ...name.trim().split(/\s+/).filter((w) => w.length > 3)]) {
        text = text.split(n).join("[name]");
      }
    }
  }
  return redact(text).slice(0, 6000);
}
