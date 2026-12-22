// POST: upload an audio clip, return a transcript for the user to EDIT AND CONFIRM before
// it is saved as a milestone (Should-have, Spec 9.7). Audio is not stored.
import { NextResponse } from "next/server";
import { toFile } from "openai";
import { ApiError, handleError, requireApiRole } from "@/lib/api";
import { enforceRateLimit, logAi, transcriptionClient } from "@/lib/ai/client";
import { env } from "@/lib/env";

// Vercel rejects request bodies above about 4.5 MB, so larger files would fail with an unclear error.
const MAX_BYTES = 4 * 1024 * 1024;

export async function POST(req: Request) {
  try {
    const { user, profile } = await requireApiRole(["complainant"]);
    await enforceRateLimit(user.id);
    const form = await req.formData();
    const file = form.get("audio");
    if (!(file instanceof File)) throw new ApiError(400, "No audio received.");
    if (file.size > MAX_BYTES) throw new ApiError(413, "The recording is too long. Please keep it under 4 MB (about 4 minutes of speech).");
    if (!file.type.startsWith("audio/")) throw new ApiError(415, "Please upload an audio recording.");

    const started = Date.now();
    const result = await transcriptionClient().audio.transcriptions.create({
      model: env.transcriptionModel(),
      file: await toFile(Buffer.from(await file.arrayBuffer()), file.name || "clip.webm", { type: file.type }),
      language: profile.preferred_language === "sw" ? "sw" : undefined,
    });
    await logAi({
      userId: user.id,
      feature: "transcribe",
      model: env.transcriptionModel(),
      input: `audio:${file.size}`,
      output: { chars: result.text.length },
      latency: Date.now() - started,
      flagged: false,
    });
    return NextResponse.json({ transcript: result.text });
  } catch (e) {
    return handleError(e);
  }
}

// AI calls can take 10-30s: allow up to 60s on Vercel.
export const maxDuration = 60;
