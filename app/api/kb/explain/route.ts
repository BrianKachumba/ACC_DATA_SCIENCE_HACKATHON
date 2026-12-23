// POST { document_title, section_label, lang }: a plain-language explanation of one law section,
// shown under its quote. The section text comes from the knowledge base, never from the request,
// so this cannot be used to send other text to the AI. Each explanation is written once and reused.
import { NextResponse } from "next/server";
import { z } from "zod";
import { ApiError, handleError, parseBody, requireApiRole } from "@/lib/api";
import { AiFailure, enforceRateLimit } from "@/lib/ai/client";
import { runExplainSection } from "@/lib/ai/pipelines";
import { EXPLAIN_PROMPT_VERSION } from "@/lib/ai/prompts";
import { createAdminClient } from "@/lib/db/admin";

const Body = z.object({
  document_title: z.string().trim().min(1).max(300),
  section_label: z.string().trim().min(1).max(300),
  lang: z.enum(["en", "sw"]),
});

export async function POST(req: Request) {
  try {
    const { supabase, user } = await requireApiRole(["complainant", "officer", "supervisor", "admin"]);
    const b = await parseBody(req, Body);
    const { data: doc } = await supabase.from("kb_documents").select("id, title").eq("title", b.document_title).maybeSingle();
    if (!doc) throw new ApiError(404, "That source was not found.");
    const { data: chunk } = await supabase.from("kb_chunks").select("id, content").eq("document_id", doc.id).eq("section_label", b.section_label).limit(1).maybeSingle();
    if (!chunk) throw new ApiError(404, "That section was not found.");

    const { data: saved } = await supabase
      .from("kb_explanations")
      .select("explanation")
      .eq("chunk_id", chunk.id)
      .eq("lang", b.lang)
      .eq("prompt_version", EXPLAIN_PROMPT_VERSION)
      .maybeSingle();
    if (saved) return NextResponse.json({ explanation: saved.explanation, cached: true });

    await enforceRateLimit(user.id);
    let res;
    try {
      res = await runExplainSection({ userId: user.id, lang: b.lang, title: doc.title, section: b.section_label, text: chunk.content });
    } catch (e) {
      if (e instanceof AiFailure) throw new ApiError(502, b.lang === "sw" ? "Maelezo hayakupatikana sasa hivi. Tafadhali jaribu tena baadaye." : "The explanation could not be written right now. Please try again later.");
      throw e;
    }
    await createAdminClient()
      .from("kb_explanations")
      .upsert({ chunk_id: chunk.id, lang: b.lang, prompt_version: EXPLAIN_PROMPT_VERSION, explanation: res.data.explanation, model: res.model } as never, { onConflict: "chunk_id,lang,prompt_version" });
    return NextResponse.json({ explanation: res.data.explanation, cached: false });
  } catch (e) {
    return handleError(e);
  }
}

export const maxDuration = 60;
