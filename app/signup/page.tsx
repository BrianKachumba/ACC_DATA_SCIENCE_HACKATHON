"use client";
// 9.2 Sign up: consent required, email verification before the first case.
import { useState } from "react";
import Link from "next/link";
import { createClient } from "@/lib/db/browser";
import { begin } from "@/lib/waiting";
import { Button, Card, ErrorBox, ErrorSummary, FieldError, Input, Label, PasswordInput, Select } from "@/components/ui";
import { CONSENT_VERSION } from "@/lib/consent";

export default function SignupPage() {
  const [form, setForm] = useState({ full_name: "", email: "", password: "", phone: "", preferred_language: "en" });
  const [consent, setConsent] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [sent, setSent] = useState(false);
  const [errs, setErrs] = useState<Record<string, string>>({});

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    const v: Record<string, string> = {};
    if (!form.full_name.trim()) v.full_name = "Enter your full name";
    if (!/^\S+@\S+\.\S+$/.test(form.email)) v.email = "Enter an email address like name@example.com";
    if (form.password.length < 10) v.password = "Use a password of at least 10 characters";
    if (!consent) v.consent = "Tick the box to confirm you have read the privacy policy and understand this is not legal advice";
    setErrs(v);
    const first = Object.keys(v)[0];
    if (first) {
      document.getElementById(first)?.focus();
      return;
    }
    setLoading(true);
    const done = begin({ kind: "work", label: "Creating your account" });
    const supabase = createClient();
    const { error } = await supabase.auth.signUp({
      email: form.email,
      password: form.password,
      options: {
        emailRedirectTo: `${window.location.origin}/auth/callback`,
        data: {
          full_name: form.full_name,
          phone: form.phone,
          preferred_language: form.preferred_language,
          consent_version: CONSENT_VERSION,
        },
      },
    });
    done();
    setLoading(false);
    if (error) return setError(error.message);
    setSent(true);
  }

  if (sent) {
    return (
      <Card className="mx-auto max-w-md text-center">
        <h1 className="font-serif text-2xl font-semibold">Check your email</h1>
        <p className="mt-2 text-sm text-muted">
          We sent a link to <strong>{form.email}</strong>. Open it to verify your email, then you can start your first case.
        </p>
      </Card>
    );
  }

  return (
    <Card className="mx-auto mt-4 max-w-md sm:mt-10">
      <h1 className="font-serif text-2xl font-semibold">Create your account</h1>
      <p className="mt-1 text-sm text-muted">Your case stays private to you unless you choose to file a complaint.</p>
      <form onSubmit={submit} noValidate className="mt-5 space-y-4">
        <ErrorSummary errors={Object.entries(errs).filter(([, m]) => m).map(([field, message]) => ({ field, message }))} />
        <div>
          <Label htmlFor="full_name">Full name</Label>
          <FieldError id="full_name_err" message={errs.full_name} />
          <Input id="full_name" aria-invalid={!!errs.full_name} aria-describedby={errs.full_name ? "full_name_err" : undefined} required value={form.full_name} onChange={(e) => setForm({ ...form, full_name: e.target.value })} />
        </div>
        <div>
          <Label htmlFor="email">Email</Label>
          <FieldError id="email_err" message={errs.email} />
          <Input id="email" aria-invalid={!!errs.email} aria-describedby={errs.email ? "email_err" : undefined} type="email" required autoComplete="email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} />
        </div>
        <div>
          <Label htmlFor="password" hint="At least 10 characters.">Password</Label>
          <FieldError id="password_err" message={errs.password} />
          <PasswordInput id="password" aria-invalid={!!errs.password} aria-describedby={errs.password ? "password_err" : undefined} required minLength={10} autoComplete="new-password" value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} />
        </div>
        <div>
          <Label htmlFor="phone" hint="Optional.">Phone</Label>
          <Input id="phone" type="tel" value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} />
        </div>
        <div>
          <Label htmlFor="lang">Preferred language</Label>
          <Select id="lang" value={form.preferred_language} onChange={(e) => setForm({ ...form, preferred_language: e.target.value })}>
            <option value="en">English</option>
            <option value="sw">Kiswahili</option>
          </Select>
        </div>
        <FieldError id="consent_err" message={errs.consent} />
        <label className={"flex items-start gap-3 rounded-lg bg-paper p-3 text-sm ring-1 " + (errs.consent ? "ring-danger" : "ring-line")}>
          <input type="checkbox" id="consent" className="mt-0.5 h-4 w-4 shrink-0 accent-brand" checked={consent} onChange={(e) => setConsent(e.target.checked)} aria-describedby={errs.consent ? "consent_err" : undefined} />
          <span>
            I have read the <Link href="/privacy" target="_blank" className="text-brand underline">privacy policy</Link>. I understand
            HakiLens gives <strong>legal information, not legal advice</strong>, does not replace an advocate, and that my case text is
            processed by an AI service outside Kenya.
          </span>
        </label>
        {error && <ErrorBox message={error} />}
        <Button type="submit" className="w-full" disabled={loading} busy={loading}>
          {loading ? "Creating account…" : "Create account"}
        </Button>
        <p className="text-center text-sm text-muted">
          Already have an account? <Link href="/login" className="text-brand underline">Log in</Link>
        </p>
      </form>
    </Card>
  );
}
