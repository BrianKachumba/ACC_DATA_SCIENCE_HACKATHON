// 9.1 Landing page. The example sits on the flag's stripes, where the shield sits on the flag.
import Link from "next/link";
import { getT } from "@/lib/i18n-server";
import { FlagStripes } from "@/components/Flag";

const primary = "inline-flex min-h-12 items-center rounded-lg bg-brand px-6 font-semibold text-on-brand hover:bg-brand-dark";

export default async function Landing() {
  const { t } = await getT();
  return (
    <div className="-my-6 sm:-my-9">
      <section className="bleed overflow-hidden bg-card">
        <div className="mx-auto grid max-w-6xl md:grid-cols-[1.15fr_1fr] md:gap-14">
          <div className="px-4 py-12 md:py-20">
            <h1 className="text-balance font-serif text-[2.1rem] font-semibold leading-[1.1] tracking-tight sm:text-5xl lg:text-[3.25rem]">{t("landing.title")}</h1>
            <p className="mt-5 max-w-[31rem] text-lg text-muted">{t("landing.subtitle")}</p>
            <div className="mt-7 flex flex-wrap gap-3">
              <Link href="/signup" className={primary}>
                {t("nav.start")}
              </Link>
              <Link href="/login" className="inline-flex min-h-12 items-center rounded-lg border border-line bg-card px-6 font-semibold text-brand hover:bg-paper">
                {t("landing.haveAccount")}
              </Link>
            </div>
            <p className="mt-6 text-sm text-muted">{t("landing.notAdvice")}</p>
          </div>
          <div className="relative grid place-items-center px-4 py-14 md:px-0">
            <FlagStripes className="absolute inset-y-0 left-0 w-screen md:-left-6" />
            <div className="relative w-full max-w-[25.5rem] rounded-2xl bg-card p-6 shadow-2xl md:mr-4 md:w-[calc(100%-1rem)]">
              <p className="text-[13px] font-semibold text-muted">{t("landing.exampleLabel")}</p>
              <p className="mt-2 font-serif text-xl leading-snug">&ldquo;{t("landing.exampleQuote")}&rdquo;</p>
              <div className="mt-4 space-y-2.5 text-[15px]">
                <p><strong className="font-semibold">{t("landing.exampleMeaning")}</strong> {t("landing.exampleMeaningText")}</p>
                <p><strong className="font-semibold">{t("landing.exampleOptions")}</strong> {t("landing.exampleOptionsText")}</p>
                <p><strong className="font-semibold">{t("landing.exampleQuestions")}</strong> {t("landing.exampleQuestionsText")}</p>
              </div>
              <p className="mt-4 border-t border-line pt-3 text-[13px] text-muted">{t("landing.exampleFoot")}</p>
            </div>
          </div>
        </div>
      </section>

      <section id="how" aria-labelledby="how-h" className="scroll-mt-20 py-14">
        <h2 id="how-h" className="font-serif text-3xl font-semibold tracking-tight">{t("landing.how.title")}</h2>
        <ol className="mt-6 grid gap-8 sm:grid-cols-3 sm:gap-10">
          {([1, 2, 3] as const).map((n) => (
            <li key={n} className={`border-t-4 pt-4 ${["border-ink", "border-flag-red", "border-flag-green"][n - 1]}`}>
              <h3 className="text-lg font-semibold">{n}. {t(`landing.how.${n}.title`)}</h3>
              <p className="mt-1.5 text-muted">{t(`landing.how.${n}.text`)}</p>
            </li>
          ))}
        </ol>
      </section>

      <section aria-labelledby="fair-h" className="border-t border-line py-14">
        <h2 id="fair-h" className="font-serif text-3xl font-semibold tracking-tight">{t("landing.fair.title")}</h2>
        <ul className="mt-6 grid gap-x-10 gap-y-4 sm:grid-cols-2">
          {([1, 2, 3, 4] as const).map((n) => (
            <li key={n}>{t(`landing.fair.${n}`)}</li>
          ))}
        </ul>
      </section>

      <section className="bleed bg-flag-black text-white">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-x-16 gap-y-7 px-4 py-12">
          <div className="max-w-2xl flex-[1_1_26rem]">
            <p className="text-balance font-serif text-2xl leading-snug sm:text-[1.75rem]">{t("landing.art48")}</p>
            <p className="mt-2.5 text-[15px] text-white/85">{t("landing.art48.source")}</p>
          </div>
          <ul className="space-y-1">
            {([["/research", "landing.see.science"], ["/evals", "landing.see.tests"], ["/break", "footer.break"]] as const).map(([href, k]) => (
              <li key={href}><Link href={href} className="inline-block py-1.5 underline underline-offset-4 hover:no-underline">{t(k)}</Link></li>
            ))}
          </ul>
        </div>
      </section>
    </div>
  );
}
