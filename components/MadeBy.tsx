// Says who wrote a piece of text on a staff page: the AI (checked by code) or code alone.
export default function MadeBy({ by, model }: { by: "ai" | "rules"; model?: string | null }) {
  return (
    <span className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-[13px] font-medium ring-1 ${by === "ai" ? "bg-accent-soft text-ink ring-accent/30" : "bg-paper text-muted ring-line"}`} title={by === "ai" ? "Written by AI. Every amount, date and reference in it was checked against the record." : "Written by fixed rules from the record. No AI was used."}>
      {by === "ai" ? `Written by AI, checked against the record${model ? ` · ${model}` : ""}` : "Written by rules, no AI"}
    </span>
  );
}
