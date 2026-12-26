// POST { mode: "input" | "output", text }: runs HakiLens's fixed safety checks on the text. No AI,
// nothing stored, no login; it only shows what the checks do.
import { NextResponse } from "next/server";
import { z } from "zod";
import { handleError, parseBody } from "@/lib/api";
import { checkInput, checkOutput } from "@/lib/break";

const Body = z.object({ mode: z.enum(["input", "output"]), text: z.string().trim().min(1).max(4000) });

export async function POST(req: Request) {
  try {
    const b = await parseBody(req, Body);
    return NextResponse.json(b.mode === "input" ? checkInput(b.text) : checkOutput(b.text));
  } catch (e) {
    return handleError(e);
  }
}
