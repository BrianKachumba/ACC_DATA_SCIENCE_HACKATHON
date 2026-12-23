// Plain-language privacy policy (Spec 13). HAVE A LAWYER REVIEW BEFORE LAUNCH and confirm
// obligations with the Office of the Data Protection Commissioner.
import { Card, PageHeader } from "@/components/ui";
import { CONSENT_VERSION } from "@/lib/consent";

export default function PrivacyPage() {
  return (
    <div className="mx-auto max-w-3xl">
      <PageHeader title="Privacy policy" subtitle={`Version ${CONSENT_VERSION}. Written in plain language.`} />
      <Card className="space-y-4 text-sm leading-relaxed">
        <section>
          <h2 className="font-semibold">What HakiLens is</h2>
          <p>HakiLens gives legal information, not legal advice. It does not replace an advocate. It never tracks anyone; it only uses what you choose to type or record.</p>
        </section>
        <section>
          <h2 className="font-semibold">What we collect and why</h2>
          <p>Your name, email, optional phone number and language, so you can log in and we can contact you about a complaint. The case details, timeline entries and messages you enter, so HakiLens can explain your case. We collect only what is needed for these purposes.</p>
        </section>
        <section>
          <h2 className="font-semibold">AI processing</h2>
          <p>Your case text is sent to an AI service (Google Gemini) to produce summaries and explanations. Its servers are outside Kenya. Phone numbers, email addresses and ID numbers are removed before sending. HakiLens does not keep the text it sends, only the AI&apos;s answer. AI outputs are labelled as AI generated.</p>
          <p>This demonstration uses fictional cases only, on a free AI tier that must not receive real personal data. Before real use, HakiLens moves to an AI service under a data processing agreement, as the Data Protection Act, 2019 requires for data sent outside Kenya.</p>
        </section>
        <section>
          <h2 className="font-semibold">Who can see your information</h2>
          <p>Only you can see your cases. Advocates Complaints Commission staff can see a complaint only after you submit it, and only the timeline entries you tick to share. Every staff view and action is recorded in an audit log.</p>
        </section>
        <section>
          <h2 className="font-semibold">Security</h2>
          <p>Data is sent over HTTPS and encrypted at rest by our database provider. Access is restricted by role in the database itself.</p>
        </section>
        <section>
          <h2 className="font-semibold">Your rights</h2>
          <p>Under the Kenya Data Protection Act, 2019 you can ask to see, correct or delete your data. You can delete your account and all unfiled data at any time in Settings. A complaint already submitted to the ACC becomes part of its records and is kept, with only the items you shared.</p>
        </section>
      </Card>
    </div>
  );
}
