#!/usr/bin/env python3
"""Convert a Kenya Law (Laws.Africa) legislation PDF into a HakiLens kb/*.md file.

The legal text is copied VERBATIM from the PDF (via pdftotext). The script only:
  - drops the cover, licence and contents pages and the amendment history block,
  - removes running page headers and page numbers,
  - re-joins lines that the PDF wrapped mid-sentence,
  - splits the text into one "## " section per provision, using the PDF's own contents list.

Usage:
  python3 -I scripts/kenyalaw-pdf-to-kb.py <pdf> <out.md> --style act|order|rules|numbered \
      --title "Advocates Act (Cap. 16)" --doc-type statute

Styles (how a provision is labelled in citations):
  act       s.53 Establishment of Complaints Commission
  order     para. 22 ...    plus "Schedule N" sections
  rules     r.7 Quorum
  numbered  r.4             (rules with no headings: numbered paragraphs only)
Needs: pdftotext (poppler-utils).
"""
import argparse
import re
import subprocess
import sys


def page_texts(pdf):
    info = subprocess.run(["pdfinfo", pdf], capture_output=True, text=True, check=True).stdout
    n = int(re.search(r"^Pages:\s+(\d+)", info, re.M).group(1))
    pages = []
    for i in range(1, n + 1):
        t = subprocess.run(["pdftotext", "-raw", "-f", str(i), "-l", str(i), "-enc", "UTF-8", pdf, "-"],
                           capture_output=True, text=True, check=True).stdout
        # Typographic ligatures back to plain letters (characters only; no words change).
        for lig, plain in (("\ufb00", "ff"), ("\ufb01", "fi"), ("\ufb02", "fl"), ("\ufb03", "ffi"), ("\ufb04", "ffl")):
            t = t.replace(lig, plain)
        pages.append(t.replace("\f", ""))
    return pages


def meta(pages):
    first = "\n".join(pages[:3])
    uri = re.search(r"FRBR URI:\s*(\S+)", first)
    asat = re.search(r"Legislation as at (\d{1,2} \w+ \d{4})", first)
    return (uri.group(1) if uri else None), (asat.group(1) if asat else None)


MONTHS = {m: i for i, m in enumerate(
    "January February March April May June July August September October November December".split(), 1)}


def iso(d):
    day, mon, year = d.split()
    return f"{year}-{MONTHS[mon]:02d}-{int(day):02d}"


def toc_entries(pages):
    """Parse the contents pages: lines like '53. Establishment of Complaints Commission ..... 19'."""
    entries = []
    for p in pages:
        if "...." not in p:
            continue
        for line in p.splitlines():
            m = re.match(r"^(?:Section\s+)?(\d+[A-Z]?)\.?\s+(.*?)\s*\.{4,}\s*\d+\s*$", line.strip())
            if m:
                entries.append((m.group(1), m.group(2).strip().rstrip(".")))
            # Wrapped contents line (title continues on next line): handled by prefix matching later.
            elif re.match(r"^(\d+[A-Z]?)\.\s+\S", line.strip()) and "...." not in line:
                m2 = re.match(r"^(\d+[A-Z]?)\.\s+(.*)$", line.strip())
                entries.append((m2.group(1), m2.group(2).strip()))
    # Keep first occurrence of each number, in order.
    seen, out = set(), []
    for num, title in entries:
        if num not in seen:
            seen.add(num)
            out.append((num, title))
    return out


def body_lines(pages, header_re):
    """Body starts on the page containing 'Commenced on'. Drop headers, page numbers, amendment block."""
    start = next(i for i, p in enumerate(pages) if "Commenced on" in p)
    lines = []
    for p in pages[start:]:
        pl = [l.rstrip() for l in p.splitlines()]
        while pl and not pl[-1].strip():
            pl.pop()
        if pl and re.fullmatch(r"\d{1,3}", pl[-1].strip()):
            pl.pop()  # page number footer
        for l in pl:
            if re.fullmatch(header_re, l.strip()):
                continue
            if re.match(r"^Part [IVXL]+ [–-] ", l.strip()):
                continue
            lines.append(l)
    # Drop everything up to and including the amendment / revision history block.
    last_meta = max((i for i, l in enumerate(lines) if re.match(r"^\s*\[(Amended|Revised|Note)|^Note:|^Commenced on|^Assented to|^Published in Kenya Gazette", l)), default=-1)
    return lines[last_meta + 1:]


def is_list_start(s):
    return bool(re.match(r"^(\(\w{1,5}\)|\[|\d+[A-Z]?\.|Part [IVX]+|SCHEDULE|FIRST SCHEDULE|SECOND SCHEDULE|Provided|Notes?\.?$|[A-Z][A-Z ,'’()—–-]{6,}$)", s))


def join_wrapped(lines):
    """Re-join lines the PDF wrapped mid-sentence. Words are never changed, only line breaks."""
    out = []
    for raw in lines:
        s = raw.strip()
        if not s:
            if out and out[-1] != "":
                out.append("")
            continue
        if out and out[-1] and not is_list_start(s) and not re.search(r"[:;.]$|—$|–$", out[-1]) and not out[-1].startswith("## "):
            out[-1] = out[-1] + " " + s
        else:
            out.append(s)
    text = "\n".join(out)
    # Repair hyphens that the PDF split across a line ("Attorney- General" -> "Attorney-General").
    text = re.sub(r"(?<=[A-Za-z])- (?=[A-Za-z])", "-", text)
    return text


def split_by_toc(lines, toc, label_fmt, schedules=False):
    """Find each contents entry in order in the body and cut sections there."""
    starts = []
    pos = 0
    for num, title in toc:
        pat = re.compile(rf"^{re.escape(num)}\.?(?:\s+(.*))?$")
        found = None
        for i in range(pos, len(lines)):
            m = pat.match(lines[i].strip())
            if not m:
                continue
            body_start = ((m.group(1) or "") + " " + (lines[i + 1].strip() if i + 1 < len(lines) else "")).strip()
            key = re.sub(r"\W+", "", title.lower())[:18]
            if not key or re.sub(r"\W+", "", body_start.lower()).startswith(key):
                found = i
                break
        if found is None:
            print(f"  ! could not find section {num} {title[:40]}", file=sys.stderr)
            continue
        starts.append((found, num, title))
        pos = found + 1
    sched_starts = []
    if schedules:
        for i in range(pos, len(lines)):
            m = re.fullmatch(r"SCHEDULE (\d+)", lines[i].strip())
            if m:
                sched_starts.append((i, m.group(1)))
    end_markers = [i for i, l in enumerate(lines) if re.match(r"^(FIRST|SECOND) SCHEDULE", l.strip())]
    cuts = [(i, "sec", num, title) for i, num, title in starts] + [(i, "sch", num, None) for i, num in sched_starts]
    cuts.sort()
    sections = []
    for k, (i, kind, num, title) in enumerate(cuts):
        j = cuts[k + 1][0] if k + 1 < len(cuts) else (min([e for e in end_markers if e > i], default=len(lines)))
        if kind == "sec":
            first = re.sub(rf"^{re.escape(num)}\.?\s*", "", lines[i].strip())
            body = lines[i + 1:j]
            # Heading may wrap onto the next line: consume continuation that belongs to the title.
            full_title = first
            while body and title and len(full_title) < len(title) and title.lower().startswith(full_title.lower()) and body[0].strip():
                full_title = (full_title + " " + body[0].strip()).strip()
                body = body[1:]
            if full_title.startswith("[") and "Repealed" in full_title or full_title.startswith("[Deleted"):
                continue  # repealed / deleted provisions carry no law
            if not title:
                # Rules with no headings: the first line is already text.
                body = [first] + body
                label = label_fmt(num, "")
            else:
                label = label_fmt(num, title)
                if not first.lower().startswith(title.lower()[:12]):
                    body = [first] + body  # heading missing in body: keep text
            sections.append((label, join_wrapped(body)))
        else:
            body = lines[i + 1:j]
            # Schedule titles are ALL CAPS and may wrap over several lines.
            head = []
            while body and body[0].strip() and body[0].strip() == body[0].strip().upper() and not body[0].strip().startswith("["):
                head.append(body[0].strip())
                body = body[1:]
            heading = " ".join(head).capitalize()
            sections.append((f"Schedule {num} {heading}".strip(), join_wrapped(body)))
    return sections


def numbered_rules(lines, label_fmt):
    """Rules with no headings: cut at sequential '1.', '2.', ... at the start of a line."""
    cuts, expect = [], 1
    for i, l in enumerate(lines):
        if re.match(rf"^{expect}\.\s", l.strip()):
            cuts.append((i, expect))
            expect += 1
    sections = []
    for k, (i, n) in enumerate(cuts):
        j = cuts[k + 1][0] if k + 1 < len(cuts) else len(lines)
        first = re.sub(rf"^{n}\.\s+", "", lines[i].strip())
        sections.append((label_fmt(str(n), ""), join_wrapped([first] + lines[i + 1:j])))
    return sections


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("pdf")
    ap.add_argument("out")
    ap.add_argument("--style", required=True, choices=["act", "order", "rules", "numbered"])
    ap.add_argument("--title", required=True)
    ap.add_argument("--doc-type", default="statute")
    a = ap.parse_args()

    pages = page_texts(a.pdf)
    uri, asat = meta(pages)
    header = pages[2].splitlines()[0].strip() if len(pages) > 2 else ""
    header_re = re.escape(header) + r"(\s+Kenya)?" if header else r"$^"
    lines = body_lines(pages, header_re)

    if a.style == "act":
        fmt = lambda n, t: f"s.{n} {t}".strip()
    elif a.style == "order":
        fmt = lambda n, t: f"para. {n} {t}".strip()
    else:
        fmt = lambda n, t: f"r.{n} {t}".strip()

    if a.style == "numbered":
        sections = numbered_rules(lines, fmt)
    else:
        sections = split_by_toc(lines, toc_entries(pages), fmt, schedules=(a.style == "order"))

    url = f"https://new.kenyalaw.org{uri}" if uri else ""
    fm = [
        "---",
        f"title: {a.title}",
        "source_name: Kenya Law (National Council for Law Reporting) and Laws.Africa",
        f"source_url: {url}",
        f"doc_type: {a.doc_type}",
        f"effective_date: {iso(asat) if asat else ''}",
        "status: current",
        "licence_note: Verbatim text from the official Kenya Law PDF. No copyright on legislative content; PDF licensed CC BY-NC-SA 4.0 (Kenya Law and Laws.Africa). Non-commercial use with attribution.",
        "---",
        "",
    ]
    body = [f"## {label}\n{text.strip()}\n" for label, text in sections if text.strip()]
    with open(a.out, "w", encoding="utf-8") as f:
        f.write("\n".join(fm) + "\n".join(body))
    print(f"{a.out}: {len(body)} sections, as at {asat}, {url}")


if __name__ == "__main__":
    main()
