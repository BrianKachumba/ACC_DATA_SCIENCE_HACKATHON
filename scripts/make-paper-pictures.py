"""Draws the made-up receipts for the evidence desk test as photos: slightly turned, uneven light,
and every third one worn (blurred, faded, creased). Usage: python make-paper-pictures.py papers.json outdir
papers.json holds [{id, text, truth}], printed from lib/evals/papers.ts. Needs Pillow."""
import json, random, sys
from PIL import Image, ImageDraw, ImageFilter, ImageFont, ImageEnhance

src, out = sys.argv[1], sys.argv[2]
FONTS = ["/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf", "/usr/share/fonts/truetype/dejavu/DejaVuSansMono.ttf", "/usr/share/fonts/truetype/dejavu/DejaVuSerif.ttf"]
random.seed(7)
index = []
for n, p in enumerate(json.load(open(src))):
    worn = n % 3 == 2
    font = ImageFont.truetype(FONTS[n % 3], 26)
    big = ImageFont.truetype(FONTS[n % 3], 32)
    lines = []
    for line in p["text"].split("\n"):
        while len(line) > 46:
            cut = line.rfind(" ", 0, 46)
            cut = cut if cut > 0 else 46
            lines.append(line[:cut]); line = line[cut:].strip()
        lines.append(line)
    w, h = 800, 90 + 44 * len(lines)
    paper = Image.new("RGB", (w, h), random.choice([(250, 248, 240), (244, 240, 226), (255, 255, 255)]))
    d = ImageDraw.Draw(paper)
    ink = (25, 30, 60) if not worn else (95, 98, 115)
    for i, line in enumerate(lines):
        d.text((45, 40 + 44 * i), line, font=big if i == 0 else font, fill=ink)
    if worn:
        for _ in range(3):
            y = random.randint(40, h - 40)
            d.line([(0, y), (w, y + random.randint(-14, 14))], fill=(205, 200, 188), width=3)
        paper = paper.filter(ImageFilter.GaussianBlur(1.6))
        paper = ImageEnhance.Contrast(paper).enhance(0.75)
    desk = Image.new("RGB", (w + 120, h + 120), (118, 96, 78))
    desk.paste(paper, (60, 60))
    desk = desk.rotate(random.uniform(-3.5, 3.5) * (1.8 if worn else 1), resample=Image.BICUBIC, fillcolor=(118, 96, 78))
    name = f"{n + 1:02d}.jpg"
    desk.save(f"{out}/{name}", quality=62 if worn else 78)
    index.append({"file": name, "worn": worn, "layout": p["layout"], "truth": p["truth"]})
json.dump(index, open(f"{out}/papers.json", "w"), indent=1)
print(len(index), "pictures")
