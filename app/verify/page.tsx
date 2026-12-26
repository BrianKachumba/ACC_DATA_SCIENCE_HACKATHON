import type { Metadata } from "next";
import VerifyForm from "./VerifyForm";

export const metadata: Metadata = { title: "Check a complaint receipt" };

export default async function VerifyPage({ searchParams }: { searchParams: Promise<{ ref?: string; code?: string }> }) {
  const sp = await searchParams;
  return (
    <div className="mx-auto max-w-xl space-y-6">
      <div>
        <p className="text-xs uppercase tracking-wide text-muted">Accountability</p>
        <h1 className="font-serif text-3xl font-semibold tracking-tight">Check a complaint receipt</h1>
        <p className="mt-2 text-muted">
          Every complaint filed through HakiLens gets a receipt: a fingerprint of exactly what was filed. Enter the reference number and receipt code to check that the complaint
          held by the Commission is the one that was filed, unchanged, and that its record of events is intact.
        </p>
      </div>
      <VerifyForm initialRef={sp.ref ?? ""} initialCode={sp.code ?? ""} />
      <details className="text-sm text-muted">
        <summary className="cursor-pointer">How this works</summary>
        <p className="mt-2">
          When a complaint is filed, the database computes a SHA-256 fingerprint of its reference, filing time, text and shared timeline entries, and it can never be changed
          afterwards. Each later event (status change, request, reply) carries the fingerprint of the one before it, like links in a chain. If anyone changed the complaint or an earlier
          event, the fingerprints would no longer match. This page says only whether they match; it never shows what the complaint says.
        </p>
      </details>
    </div>
  );
}
