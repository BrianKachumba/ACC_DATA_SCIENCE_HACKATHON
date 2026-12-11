// A small, safe Markdown renderer for AI answers: paragraphs, bullet and numbered lists,
// headings, **bold**, *italic* and `code`. It builds React elements (never raw HTML), so
// nothing in a model answer can inject markup.
import { Fragment, type ReactNode } from "react";

function inline(text: string, keyBase: string): ReactNode[] {
  const out: ReactNode[] = [];
  const re = /(\*\*[^*]+\*\*|`[^`]+`|\*[^*\s][^*]*\*)/g;
  let last = 0;
  let m: RegExpExecArray | null;
  let i = 0;
  while ((m = re.exec(text))) {
    if (m.index > last) out.push(text.slice(last, m.index));
    const tok = m[0];
    const k = `${keyBase}-${i++}`;
    if (tok.startsWith("**")) out.push(<strong key={k} className="font-semibold text-ink">{tok.slice(2, -2)}</strong>);
    else if (tok.startsWith("`")) out.push(<code key={k} className="rounded bg-paper px-1 py-0.5 text-[0.9em]">{tok.slice(1, -1)}</code>);
    else out.push(<em key={k}>{tok.slice(1, -1)}</em>);
    last = m.index + tok.length;
  }
  if (last < text.length) out.push(text.slice(last));
  return out;
}

type Block = { kind: "p" | "ul" | "ol" | "h"; lines: string[] };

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

export function Markdown({ text }: { text: string }) {
  const blocks = parseBlocks(text);
  return (
    <div className="space-y-3 leading-relaxed">
      {blocks.map((b, i) => {
        const k = `b${i}`;
        if (b.kind === "h") return <p key={k} className="font-semibold text-ink">{inline(b.lines[0], k)}</p>;
        if (b.kind === "ul")
          return (
            <ul key={k} className="list-disc space-y-1 pl-5 marker:text-muted">
              {b.lines.map((l, j) => <li key={j}>{inline(l, `${k}-${j}`)}</li>)}
            </ul>
          );
        if (b.kind === "ol")
          return (
            <ol key={k} className="list-decimal space-y-1 pl-5 marker:text-muted">
              {b.lines.map((l, j) => <li key={j}>{inline(l, `${k}-${j}`)}</li>)}
            </ol>
          );
        return (
          <p key={k}>
            {b.lines.map((l, j) => (
              <Fragment key={j}>
                {j > 0 && <br />}
                {inline(l, `${k}-${j}`)}
              </Fragment>
            ))}
          </p>
        );
      })}
    </div>
  );
}
