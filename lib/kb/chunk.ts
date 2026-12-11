// Knowledge base parsing and chunking (Spec 10.2). Pure functions (no server-only), shared
// by scripts/ingest-kb.ts and the admin ingest route.
//
// File format (kb/*.md):
//   ---
//   title: Advocates Act (Cap. 16)
//   source_name: Kenya Law
//   source_url: https://new.kenyalaw.org/...
//   doc_type: statute            # statute | rules | code | case | guide
//   effective_date: 2012-12-31   # optional
//   status: current              # current | repealed
//   licence_note: Public law text, reproduced from Kenya Law
//   ---
//   ## s.60 Complaints against advocates
//   ...section text...
// Each "## " heading becomes a section label; long sections are split with overlap.

export type KbMeta = {
  title: string;
  source_name: string;
  source_url?: string;
  doc_type: "statute" | "rules" | "code" | "case" | "guide";
  effective_date?: string;
  status: "current" | "repealed";
  licence_note?: string;
};

export type KbChunk = { section_label: string; content: string; index: number };

export function parseKbFile(text: string): { meta: KbMeta; body: string } {
  const m = text.match(/^---\n([\s\S]*?)\n---\n?([\s\S]*)$/);
  if (!m) throw new Error("Missing front matter (--- ... ---) at the top of the file.");
  const meta: Record<string, string> = {};
  for (const line of m[1].split("\n")) {
    const kv = line.match(/^([a-z_]+):\s*(.*?)\s*(#.*)?$/);
    if (kv) meta[kv[1]] = kv[2].replace(/^["']|["']$/g, "");
  }
  if (!meta.title || !meta.source_name || !meta.doc_type) {
    throw new Error("Front matter needs at least title, source_name and doc_type.");
  }
  return {
    meta: {
      title: meta.title,
      source_name: meta.source_name,
      source_url: meta.source_url || undefined,
      doc_type: meta.doc_type as KbMeta["doc_type"],
      effective_date: meta.effective_date || undefined,
      status: meta.status === "repealed" ? "repealed" : "current",
      licence_note: meta.licence_note || undefined,
    },
    body: m[2],
  };
}

/** Roughly 300-600 tokens per chunk: ~4 chars per token, so max ~2200 chars, overlap ~250. */
export function chunkBySection(title: string, body: string, maxChars = 2200, overlap = 250): KbChunk[] {
  const sections: { label: string; text: string }[] = [];
  let current = { label: title, text: "" };
  for (const line of body.split("\n")) {
    const h = line.match(/^#{2,3}\s+(.*)$/);
    if (h) {
      if (current.text.trim()) sections.push(current);
      current = { label: `${shortTitle(title)} ${h[1].trim()}`, text: "" };
    } else {
      current.text += line + "\n";
    }
  }
  if (current.text.trim()) sections.push(current);

  const chunks: KbChunk[] = [];
  for (const s of sections) {
    const text = s.text.replace(/\n{3,}/g, "\n\n").trim();
    if (text.length <= maxChars) {
      chunks.push({ section_label: s.label, content: text, index: chunks.length });
      continue;
    }
    let start = 0;
    let part = 1;
    while (start < text.length) {
      let end = Math.min(start + maxChars, text.length);
      if (end < text.length) {
        const para = text.lastIndexOf("\n\n", end);
        const sentence = text.lastIndexOf(". ", end);
        const cut = para > start + maxChars / 2 ? para : sentence > start + maxChars / 2 ? sentence + 1 : end;
        end = cut;
      }
      chunks.push({ section_label: `${s.label} (part ${part++})`, content: text.slice(start, end).trim(), index: chunks.length });
      if (end >= text.length) break;
      start = Math.max(end - overlap, start + 1);
    }
  }
  return chunks;
}

/** "Advocates Act (Cap. 16)" -> "Advocates Act"; "Advocates (Remuneration) Order (L.N. 64 of 1962)"
 *  -> "Advocates (Remuneration) Order". Only a trailing citation in brackets is removed. */
export function shortTitle(title: string) {
  return title
    .replace(/\s*\((?:Cap\.|L\.N\.|Legal Notice|No\.|Act No\.)[^)]*\)\s*$/i, "")
    .replace(/,?\s*\d{4}$/, "")
    .trim();
}
