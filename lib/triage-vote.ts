// Consensus voting for triage: the AI picks a category several times, the majority wins, and the
// share of runs that agree is the confidence. No dependencies, so the app and the eval runner use
// the same rule and it is unit tested.
//
// Why: one AI answer gives no sign of how sure it is, and a model's own "confidence" word is not
// measured against anything. When independent runs (temperature above 0) keep landing on the same
// category, that answer is usually right; when they scatter, the complaint is ambiguous or the
// model is guessing. /evals measures how often each agreement level was actually right, so the
// label an officer sees rests on a measured rate, not on the model's say-so.

export type VoteLevel = "high" | "medium" | "low";

export type VoteSummary = {
  /** The majority category. Ties go to the category that came up first. */
  category: string;
  /** How many runs picked each category. */
  votes: Record<string, number>;
  /** Runs that picked the majority category. */
  agree: number;
  /** Runs that returned a valid answer. */
  answered: number;
  /** Runs asked for. Failed runs are not counted as disagreement. */
  requested: number;
  /** agree / answered, from 0 to 1. */
  agreement: number;
  level: VoteLevel;
};

/**
 * high: every run agreed and at least 3 answered. medium: a clear majority (two thirds or more),
 * or every run agreed but fewer than 3 answered. low: anything else, including a single answer.
 */
export function voteLevel(agree: number, answered: number): VoteLevel {
  if (answered >= 3 && agree === answered) return "high";
  if (answered >= 2 && agree * 3 >= answered * 2) return "medium";
  return "low";
}

export function majorityVote(answers: (string | null | undefined)[], requested = answers.length): VoteSummary | null {
  const valid = answers.filter((a): a is string => !!a);
  if (!valid.length) return null;
  const votes: Record<string, number> = {};
  for (const a of valid) votes[a] = (votes[a] ?? 0) + 1;
  let category = valid[0];
  for (const a of valid) if (votes[a] > votes[category]) category = a;
  const agree = votes[category];
  return { category, votes, agree, answered: valid.length, requested, agreement: agree / valid.length, level: voteLevel(agree, valid.length) };
}

/** Runs per triage in the app (TRIAGE_VOTES, 1 to 5, default 3). 1 switches voting off. */
export function triageVotes(env: Record<string, string | undefined> = process.env): number {
  const n = Math.round(Number(env.TRIAGE_VOTES ?? 3));
  return Number.isFinite(n) ? Math.min(5, Math.max(1, n)) : 3;
}

/** Sampling temperature for voting runs (TRIAGE_VOTE_TEMPERATURE, default 0.7). Runs at 0 would all say the same thing. */
export function voteTemperature(env: Record<string, string | undefined> = process.env): number {
  const t = Number(env.TRIAGE_VOTE_TEMPERATURE ?? 0.7);
  return Number.isFinite(t) ? Math.min(2, Math.max(0, t)) : 0.7;
}

export const VOTE_LEVEL_TEXT: Record<VoteLevel, string> = {
  high: "All runs agreed",
  medium: "Most runs agreed",
  low: "Runs disagreed",
};
