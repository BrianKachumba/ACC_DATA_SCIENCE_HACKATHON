// POST (ACC staff): read the text out of a text-based PDF (a letter saved or scanned with OCR).
// Photos and image-only scans are out of scope for January: they come back with a clear message.
import { NextResponse } from "next/server";
import { ApiError, handleError, requireApiRole } from "@/lib/api";
import { extractText, getDocumentProxy } from "unpdf";

// Vercel rejects request bodies above about 4.5 MB.
const MAX_BYTES = 4 * 1024 * 1024;

export async function POST(req: Request) {
  try {
    await requireApiRole(["officer", "supervisor"]);
    const form = await req.formData().catch(() => null);
    const file = form?.get("file");
    if (!(file instanceof File)) throw new ApiError(400, "Please choose a PDF file.");
    if (file.size > MAX_BYTES) throw new ApiError(413, "This PDF is over 4 MB. Please paste the text instead.");
    const bytes = new Uint8Array(await file.arrayBuffer());
    if (!(bytes[0] === 0x25 && bytes[1] === 0x50 && bytes[2] === 0x44 && bytes[3] === 0x46)) throw new ApiError(400, "That file is not a PDF.");

    let text: string;
    let pages: number;
    try {
      const pdf = await getDocumentProxy(bytes);
      const out = await extractText(pdf, { mergePages: true });
      text = String(out.text ?? "").replace(/[ \t]+\n/g, "\n").replace(/\n{3,}/g, "\n\n").trim();
      pages = out.totalPages;
    } catch {
      throw new ApiError(422, "This PDF could not be read. If it is a photo or an image-only scan, please type or paste the text.");
    }
    if (text.replace(/\s/g, "").length < 40) {
      throw new ApiError(422, "This PDF has no readable text (it may be a photo or an image-only scan). Please type or paste the text.");
    }
    return NextResponse.json({ text: text.slice(0, 30_000), pages, truncated: text.length > 30_000, file_name: file.name.slice(0, 200) });
  } catch (e) {
    return handleError(e);
  }
}

export const maxDuration = 30;
