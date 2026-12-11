// 9.1 Landing page.
import Link from "next/link";
import { BookOpen, MessageCircleQuestion, ScrollText } from "lucide-react";
import { getT } from "@/lib/i18n-server";

export default async function Landing() {
  const { t } = await getT();
  const benefits = [
    { icon: BookOpen, title: t("landing.b1.title"), text: t("landing.b1.text") },
    { icon: MessageCircleQuestion, title: t("landing.b2.title"), text: t("landing.b2.text") },
    { icon: ScrollText, title: t("landing.b3.title"), text: t("landing.b3.text") },
  ];
  return (
    <div className="space-y-12">
      <section className="grid items-center gap-8 md:grid-cols-[1.2fr_1fr]">
        <div>
          <p className="text-sm font-medium uppercase tracking-wider text-accent">{t("landing.kicker")}</p>
          <h1 className="mt-2 font-serif text-4xl font-semibold leading-tight sm:text-5xl">
            {t("landing.title")}
          </h1>
          <p className="mt-4 max-w-xl text-lg text-muted">
            {t("landing.subtitle")}
          </p>
          <div className="mt-6 flex flex-wrap gap-3">
            <Link href="/signup" className="rounded-lg bg-brand px-5 py-3 font-medium text-on-brand hover:bg-brand-dark">
              {t("nav.start")}
            </Link>
            <Link href="/login" className="rounded-lg border border-line bg-card px-5 py-3 font-medium hover:bg-paper">
              {t("landing.haveAccount")}
            </Link>
          </div>
          <p className="mt-5 max-w-xl rounded-lg bg-warn-soft px-3 py-2 text-sm text-warn">
            {t("footer.notAdvice")}
          </p>
        </div>
        <div className="rounded-2xl border border-line bg-card p-5 shadow-sm">
          <p className="text-xs font-medium uppercase tracking-wide text-muted">{t("landing.exampleLabel")}</p>
          <p className="mt-2 font-serif text-lg">&ldquo;{t("landing.exampleQuote")}&rdquo;</p>
          <div className="mt-4 space-y-2 text-sm">
            <p><span className="font-medium">{t("landing.exampleMeaning")}</span> {t("landing.exampleMeaningText")}</p>
            <p><span className="font-medium">{t("landing.exampleOptions")}</span> {t("landing.exampleOptionsText")}</p>
            <p><span className="font-medium">{t("landing.exampleQuestions")}</span> {t("landing.exampleQuestionsText")}</p>
          </div>
          <p className="mt-4 text-xs text-muted">{t("landing.exampleFoot")}</p>
        </div>
      </section>

      <section className="grid gap-4 sm:grid-cols-3">
        {benefits.map((b) => (
          <div key={b.title} className="rounded-xl border border-line bg-card p-5">
            <b.icon className="h-6 w-6 text-brand" aria-hidden />
            <h2 className="mt-3 font-serif text-lg font-semibold">{b.title}</h2>
            <p className="mt-1 text-sm text-muted">{b.text}</p>
          </div>
        ))}
      </section>

      <section className="rounded-xl border border-line bg-brand-soft/60 p-6 text-sm">
        <h2 className="font-serif text-lg font-semibold">{t("landing.fair.title")}</h2>
        <ul className="mt-2 grid gap-1 sm:grid-cols-2">
          <li>• {t("landing.fair.1")}</li>
          <li>• {t("landing.fair.2")}</li>
          <li>• {t("landing.fair.3")}</li>
          <li>• {t("landing.fair.4")}</li>
        </ul>
        <Link href="/evals" className="mt-3 inline-block font-medium text-brand underline">{t("landing.fair.link")}</Link>
      </section>
    </div>
  );
}
