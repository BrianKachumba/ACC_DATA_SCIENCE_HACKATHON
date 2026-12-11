// Splits an AI answer into blocks (paragraph, bullet list, numbered list, heading) for
// components/Markdown.tsx. Pure and tested; it never produces HTML.

export type Block = { kind: "p" | "ul" | "ol" | "h"; lines: string[] };

export function parseBlocks(src: string): Block[] {
  const blocks: Block[] = [];
  let cur: Block | null = null;
  const push = () => {
    if (cur) blocks.push(cur);
    cur = null;
  };
  for (const raw of src.replace(/\r\n/g, "\n").split("\n")) {
    const line = raw.trimEnd();
    if (!line.trim()) {
      push();
      continue;
    }
    const ul = /^\s*[-*•]\s+(.*)$/.exec(line);
    const ol = /^\s*\d+[.)]\s+(.*)$/.exec(line);
    const h = /^\s*#{1,4}\s+(.*)$/.exec(line);
    if (h) {
      push();
      blocks.push({ kind: "h", lines: [h[1]] });
    } else if (ul) {
      if (cur?.kind !== "ul") {
        push();
        cur = { kind: "ul", lines: [] };
      }
      cur.lines.push(ul[1]);
    } else if (ol) {
      if (cur?.kind !== "ol") {
        push();
        cur = { kind: "ol", lines: [] };
      }
      cur.lines.push(ol[1]);
    } else {
      if (cur?.kind !== "p") {
        push();
        cur = { kind: "p", lines: [] };
      }
      cur.lines.push(line.trim());
    }
  }
  push();
  return blocks;
}
