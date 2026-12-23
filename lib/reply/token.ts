// Reply links for advocates: a random token in the link, only its hash in the database.
import { createHash, randomBytes } from "crypto";
import { ACC_CONFIG } from "@/lib/config/acc";

/** 32 random bytes, URL-safe: about 43 characters. */
export function newReplyToken(): string {
  return randomBytes(32).toString("base64url");
}

export function hashReplyToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

/** A token as made by newReplyToken (rejects anything else before touching the database). */
export function looksLikeReplyToken(token: string): boolean {
  return /^[A-Za-z0-9_-]{43}$/.test(token);
}

const nairobiDate = (d: Date) => new Date(d.getTime() + 3 * 3600_000).toISOString().slice(0, 10);

/** The respond-by date (Nairobi calendar day) and when the link stops working. */
export function replyDates(now = new Date(), cfg: { respondWithinDays: number; linkValidDays: number } = ACC_CONFIG.advocateReply) {
  const respondBy = new Date(`${nairobiDate(now)}T00:00:00Z`);
  respondBy.setUTCDate(respondBy.getUTCDate() + cfg.respondWithinDays);
  return {
    respondBy: respondBy.toISOString().slice(0, 10),
    expiresAt: new Date(now.getTime() + cfg.linkValidDays * 86_400_000).toISOString(),
  };
}

export { linkState, type LinkState } from "./state";
