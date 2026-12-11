"use client";
// 9.2 Sign up: consent required, email verification before the first case.
import { useState } from "react";
import Link from "next/link";
import { createClient } from "@/lib/db/browser";
import { Button, Card, ErrorBox, Input, Label, Select } from "@/components/ui";
import { CONSENT_VERSION } from "@/lib/consent";

export default function SignupPage() {
  const [form, setForm] = useState({ full_name: "", email: "", password: "", phone: "", preferred_language: "en" });
  const [consent, setConsent] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [sent, setSent] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    if (form.password.length < 10) return setError("Please use a password of at least 10 characters.");
    if (!consent) return setError("Please read and accept the privacy policy and the not-legal-advice statement.");
    setLoading(true);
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
    <Card className="mx-auto max-w-md">
      <h1 className="font-serif text-2xl font-semibold">Create your account</h1>
      <p className="mt-1 text-sm text-muted">Your case stays private to you unless you choose to file a complaint.</p>
      <form onSubmit={submit} className="mt-5 space-y-4">
        <div>
          <Label htmlFor="full_name">Full name</Label>
          <Input id="full_name" required value={form.full_name} onChange={(e) => setForm({ ...form, full_name: e.target.value })} />
        </div>
        <div>
          <Label htmlFor="email">Email</Label>
          <Input id="email" type="email" required autoComplete="email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} />
        </div>
        <div>
          <Label htmlFor="password" hint="At least 10 characters.">Password</Label>
          <Input id="password" type="password" required minLength={10} autoComplete="new-password" value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} />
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
        <label className="flex items-start gap-2 rounded-lg bg-paper p-3 text-sm">
          <input type="checkbox" className="mt-1" checked={consent} onChange={(e) => setConsent(e.target.checked)} required />
          <span>
            I have read the <Link href="/privacy" target="_blank" className="text-brand underline">privacy policy</Link>. I understand
            HakiLens gives <strong>legal information, not legal advice</strong>, does not replace an advocate, and that my case text is
            processed by an AI service.
          </span>
        </label>
        {error && <ErrorBox message={error} />}
        <Button type="submit" className="w-full" disabled={loading}>
          {loading ? "Creating account…" : "Create account"}
        </Button>
        <p className="text-center text-sm text-muted">
          Already have an account? <Link href="/login" className="text-brand underline">Log in</Link>
        </p>
      </form>
    </Card>
  );
}
