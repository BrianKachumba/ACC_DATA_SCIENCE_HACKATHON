// Drafts a letter for an officer to check. The AI writes it from the fact ledger; the letter
// checker reads it, and the AI gets one chance to fix what was found. If it still does not pass,
// or the AI is unavailable, the letter is built from the file by code. Either way the officer
// edits and sends it. SERVER ONLY.
import "server-only";
import { z } from "zod";
import { callJSON } from "@/lib/ai/client";
import { PIPELINE_J_LETTER } from "@/lib/ai/prompts";
import { userData } from "@/lib/ai/safety";
import type { LoadedCase } from "./case-file";
import { AUTHOR_LABEL } from "./ledger";
import { checkLetter, type LetterCheck } from "./letter-check";
import { templateLetter, type LetterPurpose } from "./letter-template";

const Draft = z.object({ paragraphs: z.array(z.string().min(1).max(900)).min(1).max(6) });
export const PURPOSE: Record<LetterPurpose, string> = {
  first: "Tell the advocate about the complaint and ask for their side",
  reminder: "Remind the advocate, politely, that no reply has come yet",
  clarify: "Ask the advocate about the points where the two sides differ or that were not answered",
};

export async function draftLetter(c: LoadedCase, opts: { purpose: LetterPurpose; lang: "en" | "sw"; note: string; replyBy: string; userId: string }): Promise<{ body: string; check: LetterCheck; made_by: "ai" | "rules"; model: string | null; tries: number }> {
  const ctx = { file: c.file, ledger: c.ledger, lawOnFile: c.lawOnFile };
  const facts = c.ledger.filter((f) => f.kind !== "note").map((f) => ({ id: f.id, from: AUTHOR_LABEL[f.who], date: f.date, text: f.text }));
  const base = [
    userData("facts_on_file", facts),
    userData("letter", { to: "the advocate", purpose: PURPOSE[opts.purpose], reply_by: longDate(opts.replyBy, opts.lang), language: opts.lang === "sw" ? "Kiswahili" : "English" }),
    opts.note ? userData("officer_note", opts.note) : "",
  ].filter(Boolean).join("\n\n");
  let user = base;
  for (let tries = 1; tries <= 2; tries++) {
    try {
      const r = await callJSON({ feature: "letter_draft", userId: opts.userId, schema: Draft, system: PIPELINE_J_LETTER, user });
      const body = r.data.paragraphs.join("\n\n");
      const check = checkLetter(body, ctx);
      if (check.verdict === "ok") return { body, check, made_by: "ai", model: r.model, tries };
      const wrong = check.findings.filter((f) => f.level !== "ok").map((f) => `"${f.text}": ${f.message}`);
      user = `${base}\n\n${userData("your_last_draft", body)}\n\nThe letter checker found these problems. Write the letter again without them:\n${wrong.join("\n")}`;
    } catch (e) {
      console.error("letter draft failed", (e as Error).message);
      break;
    }
  }
  const body = templateLetter(c.file, c.ledger, opts);
  return { body, check: checkLetter(body, ctx), made_by: "rules", model: null, tries: 0 };
}

export const longDate = (iso: string, lang: "en" | "sw") => new Date(`${iso}T00:00:00Z`).toLocaleDateString(lang === "sw" ? "sw-KE" : "en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });
