// POST (ACC staff): re-run the duplicate check after the officer edits the draft or types contacts.
import { NextResponse } from "next/server";
import { z } from "zod";
import { handleError, parseBody, requireApiRole } from "@/lib/api";
import { findDuplicates } from "@/lib/intake/server";

const Body = z.object({
  advocate_lsk: z.string().max(60).nullable(),
  advocate_name: z.string().max(200).nullable(),
  phone: z.string().max(40).nullable(),
  email: z.string().max(200).nullable(),
  category: z.string().max(100).nullable(),
  issues: z.array(z.string().max(1000)).max(10),
  facts: z.array(z.string().max(1000)).max(20),
});

export async function POST(req: Request) {
  try {
    const { supabase } = await requireApiRole(["officer", "supervisor"]);
    const b = await parseBody(req, Body);
    const duplicates = await findDuplicates(
      supabase,
      {
        suggested_category: (b.category ?? undefined) as never,
        issues_raised: b.issues,
        chronology: b.facts.map((f) => ({ date: "", fact: f, milestone_id: null, source: "from_email" as const })),
        advocate_details: { name: b.advocate_name, lsk_number: b.advocate_lsk, firm: null },
      },
      { phone: b.phone, email: b.email },
    );
    return NextResponse.json({ duplicates });
  } catch (e) {
    return handleError(e);
  }
}
