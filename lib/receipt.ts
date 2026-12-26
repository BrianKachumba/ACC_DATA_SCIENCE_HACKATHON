// How a complaint receipt is shown and typed. The receipt itself is the SHA-256 fingerprint the
// database sets when a complaint is filed (migration 0012). People keep the first 16 characters in
// four groups (64 bits: far too many to guess); the full 64-character value is on the print.
export function receiptCode(hash: string | null | undefined): string | null {
  if (!hash || hash.length < 16) return null;
  return hash.slice(0, 16).toUpperCase().match(/.{4}/g)!.join("-");
}

export function normaliseCode(input: string): string {
  return input.replace(/[^0-9a-fA-F]/g, "").toLowerCase();
}
