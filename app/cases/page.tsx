// 9.3 My cases.
import Link from "next/link";
import { requirePageRole } from "@/lib/auth/roles";
import { Badge, EmptyState, PageHeader } from "@/components/ui";
import { type StageCode } from "@/lib/config/stages";
import { getT } from "@/lib/i18n-server";

export default async function CasesPage() {
  const { supabase, profile } = await requirePageRole(["complainant"]);
  const { t } = await getT(profile.preferred_language);
  const { data: cases } = await supabase
    .from("cases")
    .select("id, title, stage, status, updated_at, confirmed_summary_id")
    .order("updated_at", { ascending: false });

  return (
    <div>
      <PageHeader
        title={`${t("cases.hello")}${profile.full_name ? `, ${profile.full_name.split(" ")[0]}` : ""}`}
        subtitle={t("cases.private")}
        action={
          <Link href="/cases/new" className="rounded-lg bg-brand px-4 py-2.5 text-sm font-medium text-on-brand hover:bg-brand-dark">
            {t("cases.new")}
          </Link>
        }
      />
      {!cases?.length ? (
        <EmptyState title={t("cases.none")}>
          {t("cases.noneText")} <Link href="/cases/new" className="text-brand underline">{t("cases.startCase")}</Link>
        </EmptyState>
      ) : (
        <ul className="grid gap-3 sm:grid-cols-2">
          {cases.map((c) => (
            <li key={c.id}>
              <Link
                href={c.confirmed_summary_id ? `/cases/${c.id}` : `/cases/${c.id}/summary`}
                className="block rounded-xl border border-line bg-card p-4 transition hover:border-brand"
              >
                <div className="flex items-start justify-between gap-2">
                  <p className="font-medium">{c.title}</p>
                  {c.status === "draft" && <Badge tone="warn">{t("cases.toConfirm")}</Badge>}
                </div>
                <p className="mt-1 text-sm text-muted">{t(`stage.${c.stage as StageCode}.name`)}</p>
                <p className="mt-2 text-xs text-muted">{t("cases.updated")} {new Date(c.updated_at).toLocaleDateString("en-KE")}</p>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
