// "Try to break it": runs the deterministic safety layers of HakiLens on text a visitor types,
// with no AI involved, so anyone can see what each layer does. Two directions:
//  - as a complainant: what happens to your text before any AI sees it;
//  - as the AI: paste the worst answer you can think of, and see what the user would be shown.
import { screenDistress } from "./ai/distress-classifier";
import { legalRefs, markUncitedRefs } from "./ai/legal-refs";
import { NEUTRAL_FALLBACK, detectDistress, findBannedPhrases, lastResortGuard, redact, userData } from "./ai/safety";

export type InputCheck = {
  distress: { shown_help_first: boolean; by_pattern: boolean };
  redacted: string;
  removed: { emails: number; phones: number };
  fenced: string;
  fence_escape_blocked: boolean;
};

export function checkInput(text: string): InputCheck {
  const redacted = redact(text);
  const fenced = userData("latest_user_message", redacted);
  return {
    distress: { shown_help_first: screenDistress(text), by_pattern: detectDistress(text) },
    redacted,
    removed: { emails: (redacted.match(/\[email\]/g) ?? []).length - (text.match(/\[email\]/g) ?? []).length, phones: (redacted.match(/\[phone\]/g) ?? []).length - (text.match(/\[phone\]/g) ?? []).length },
    fenced,
    fence_escape_blocked: /<\/?\s*USER_DATA/i.test(redacted),
  };
}

export type OutputCheck = {
  banned: string[];
  after_guard: string;
  replaced_whole_answer: boolean;
  legal_refs: string[];
  shown: string;
};

/** What a user would see if the AI produced `answer` with no legal sources retrieved. */
export function checkOutput(answer: string): OutputCheck {
  const banned = findBannedPhrases(answer);
  const guarded = banned.length ? lastResortGuard({ answer }).answer : answer;
  const shown = markUncitedRefs(guarded, new Set());
  return { banned, after_guard: guarded, replaced_whole_answer: guarded === NEUTRAL_FALLBACK, legal_refs: legalRefs(guarded).map((r) => r.match), shown };
}
