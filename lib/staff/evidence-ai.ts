// The two readings of one paper. SERVER ONLY.
//   PDF with text: the AI reads the text, and the rule reader reads it with no AI at all.
//   Photo or scan: two different models with different instructions read the picture.
// If one reader is unavailable, nothing is filled in on one reading alone: every field it found
// goes to the officer.
import "server-only";
import { extractText, getDocumentProxy } from "unpdf";
import { callJSON } from "@/lib/ai/client";
import { PIPELINE_K_READ_A, PIPELINE_K_READ_B } from "@/lib/ai/prompts";
import { userData } from "@/lib/ai/safety";
import { FIELDS, Reading, agree, ruleRead, type Field } from "./evidence";

export type TwoReadings = { a: Reading | null; b: Reading | null; readers: { a: string; b: string }; agreed: Reading; check: Field[] };
const EMPTY: Reading = { doc_type: "other", amount: null, date: null, payer: null, payee: null, ref: null };

export async function pdfText(bytes: Uint8Array): Promise<string> {
  try {
    const out = await extractText(await getDocumentProxy(bytes.slice()), { mergePages: false });
    return (out.text as string[]).join("\n").replace(/[ \t]+\n/g, "\n").trim();
  } catch {
    return "";
  }
}

async function aiRead(which: "a" | "b", input: { text?: string; image?: string }, userId: string): Promise<{ data: Reading; model: string } | null> {
  try {
    const r = await callJSON({
      feature: `document_reading_${which}`,
      userId,
      schema: Reading,
      system: which === "a" ? PIPELINE_K_READ_A : PIPELINE_K_READ_B,
      user: input.text ? userData("document", input.text.slice(0, 8000)) : "Read the document in the picture.",
      images: input.image ? [input.image] : undefined,
      model: which === "a" ? "main" : "fast",
      safetyScan: false,
      cacheTag: which,
    });
    return { data: r.data, model: r.model };
  } catch (e) {
    console.error(`document reading ${which} failed`, (e as Error).message);
    return null;
  }
}

/** Combine two readings. With only one, every value it found is left for the officer to confirm. */
export function combine(a: Reading | null, b: Reading | null): { agreed: Reading; check: Field[] } {
  if (a && b) return agree(a, b);
  const only = a ?? b;
  return { agreed: EMPTY, check: only ? FIELDS.filter((f) => only[f] != null) : [...FIELDS] };
}

export async function readTwice(bytes: Uint8Array, mime: string, userId: string): Promise<TwoReadings> {
  const text = mime === "application/pdf" ? await pdfText(bytes) : "";
  if (text.replace(/\s/g, "").length >= 30) {
    const a = await aiRead("a", { text }, userId);
    const b = ruleRead(text);
    return { a: a?.data ?? null, b, readers: { a: a?.model ?? "AI unavailable", b: "rule reader (no AI)" }, ...combine(a?.data ?? null, b) };
  }
  if (mime === "application/pdf") return { a: null, b: null, readers: { a: "no text in this PDF", b: "no text in this PDF" }, ...combine(null, null) };
  const image = `data:${mime};base64,${Buffer.from(bytes).toString("base64")}`;
  const [a, b] = await Promise.all([aiRead("a", { image }, userId), aiRead("b", { image }, userId)]);
  return { a: a?.data ?? null, b: b?.data ?? null, readers: { a: a?.model ?? "AI unavailable", b: b?.model ?? "AI unavailable" }, ...combine(a?.data ?? null, b?.data ?? null) };
}
