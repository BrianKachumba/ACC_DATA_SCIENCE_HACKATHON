// POST { reference, code }: public check of a complaint receipt. Answers only yes/no questions
// (does the code match, is the complaint unchanged since filing, is its event chain intact), never
// what the complaint says. A 16-character code has 2^64 possibilities, so it cannot be guessed.
import { NextResponse } from "next/server";
import { z } from "zod";
import { handleError, parseBody } from "@/lib/api";
import { createClient } from "@/lib/db/server";
import { normaliseCode } from "@/lib/receipt";

const Body = z.object({ reference: z.string().trim().min(5).max(40), code: z.string().trim().min(16).max(120) });

export async function POST(req: Request) {
  try {
    const body = await parseBody(req, Body);
    const supabase = await createClient();
    const { data, error } = await supabase.rpc("verify_receipt" as never, { p_reference: body.reference, p_code: normaliseCode(body.code) } as never);
    if (error) throw error;
    const r = (Array.isArray(data) ? data[0] : data) as { found: boolean; matches: boolean; unchanged: boolean; events: number; chain_ok: boolean; filed_on: string | null } | null;
    if (!r?.found || !r.matches) return NextResponse.json({ result: "no_match" });
    return NextResponse.json({ result: r.unchanged && r.chain_ok ? "intact" : "changed", unchanged: r.unchanged, chain_ok: r.chain_ok, events: r.events, filed_on: r.filed_on });
  } catch (e) {
    return handleError(e);
  }
}
