// Builds the full-text half of the hybrid search query (pure, shared with the eval runner).
const STOP = new Set(
  "the a an and or of to in on for is are was were be been my me i you your our we it this that with what how when why who does do did can could should would will at by from as about into have has had not no yes".split(" "),
);
export function keywordQuery(text: string): string {
  const words = text
    .toLowerCase()
    .replace(/[^a-z0-9.\s]/g, " ")
    .split(/\s+/)
    .filter((w) => w.length > 2 && !STOP.has(w));
  return [...new Set(words)].slice(0, 12).join(" or ");
}

