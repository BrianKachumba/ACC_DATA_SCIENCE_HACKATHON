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
    <div className="space-y-16">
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
            <Link href="/login" className="rounded-lg px-5 py-3 font-medium text-brand ring-1 ring-line hover:bg-card">
              {t("landing.haveAccount")}
            </Link>
          </div>
          <p className="mt-5 max-w-xl rounded-lg bg-warn-soft px-3 py-2 text-sm text-warn">
            {t("footer.notAdvice")}
          </p>
        </div>
        <div className="rounded-2xl bg-card p-6 shadow-sm ring-1 ring-line/80">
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

      <section aria-labelledby="how-h" className="space-y-6">
        <h2 id="how-h" className="font-serif text-2xl font-semibold tracking-tight sm:text-3xl">{t("landing.how.title")}</h2>
        <ol className="grid gap-6 sm:grid-cols-3">
          {([1, 2, 3] as const).map((n) => (
            <li key={n} className="flex gap-3">
              <span className="grid h-8 w-8 shrink-0 place-items-center rounded-full bg-brand font-semibold text-on-brand tabular">{n}</span>
              <span>
                <span className="block font-semibold text-ink">{t(`landing.how.${n}.title`)}</span>
                <span className="mt-1 block text-sm text-muted">{t(`landing.how.${n}.text`)}</span>
              </span>
            </li>
          ))}
        </ol>
        <figure className="overflow-hidden rounded-2xl bg-paper p-2 shadow-sm ring-1 ring-line sm:p-3">
          <div className="mb-2 flex gap-1.5 px-1" aria-hidden>
            <span className="h-2.5 w-2.5 rounded-full bg-line" />
            <span className="h-2.5 w-2.5 rounded-full bg-line" />
            <span className="h-2.5 w-2.5 rounded-full bg-line" />
          </div>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/product-workspace.webp" alt={t("landing.how.shotAlt")} width={1400} height={730} loading="lazy" className="w-full rounded-xl bg-card" />
          <figcaption className="px-1 pt-2 text-xs text-muted">{t("landing.how.shotCaption")}</figcaption>
        </figure>
      </section>

      <section className="grid gap-4 sm:grid-cols-3">
        {benefits.map((b) => (
          <div key={b.title} className="rounded-2xl bg-card p-5 ring-1 ring-line/80">
            <b.icon className="h-6 w-6 text-brand" aria-hidden />
            <h2 className="mt-3 font-serif text-lg font-semibold">{b.title}</h2>
            <p className="mt-1 text-sm text-muted">{b.text}</p>
          </div>
        ))}
      </section>

      <section className="rounded-2xl bg-brand-soft/60 p-6 text-sm ring-1 ring-brand/15">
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
