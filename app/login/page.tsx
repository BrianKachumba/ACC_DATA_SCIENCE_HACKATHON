"use client";
// 9.2 Login (Supabase Auth applies its own rate limits to login attempts).
import { Suspense, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { createClient } from "@/lib/db/browser";
import { begin } from "@/lib/waiting";
import { Button, Card, ErrorBox, Input, Label, PasswordInput } from "@/components/ui";

function LoginForm() {
  const params = useSearchParams();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(params.get("error"));
  const [loading, setLoading] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true);
    setError(null);
    const done = begin({ kind: "page", label: "Logging in" });
    const { error } = await createClient().auth.signInWithPassword({ email, password });
    if (error) {
      done();
      setLoading(false);
      return setError(
        error.message.includes("Email not confirmed")
          ? "Verify your email first. Open the link we sent to your inbox, then log in."
          : "The email or password is not right. Check them and try again.",
      );
    }
    const next = params.get("next");
    // The logo stays until the new page replaces this one.
    window.location.href = next && next.startsWith("/") && !next.startsWith("//") ? next : "/auth/redirect";
  }

  return (
    <Card className="mx-auto mt-4 max-w-md sm:mt-10">
      <h1 className="font-serif text-2xl font-semibold">Log in</h1>
      <p className="mt-1 text-sm text-muted">Welcome back. Your cases are private to you.</p>
      <form onSubmit={submit} className="mt-5 space-y-4">
        <div>
          <Label htmlFor="email">Email</Label>
          <Input id="email" type="email" required autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} />
        </div>
        <div>
          <Label htmlFor="password">Password</Label>
          <PasswordInput id="password" required autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} />
        </div>
        {error && <ErrorBox message={error} />}
        <Button type="submit" className="w-full" disabled={loading} busy={loading}>
          {loading ? "Logging in…" : "Log in"}
        </Button>
        <p className="text-center text-sm text-muted">
          New here? <Link href="/signup" className="text-brand underline">Create an account</Link>
        </p>
      </form>
    </Card>
  );
}

export default function LoginPage() {
  return (
    <Suspense>
      <LoginForm />
    </Suspense>
  );
}
