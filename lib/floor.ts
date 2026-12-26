// "The AI can only make things stricter." A fixed rule sets a floor; the AI can raise caution above
// it, never lower it below. Used for distress (patterns or classifier or AI) and triage urgency
// (rules or AI, whichever is higher). A coached complaint, a prompt injection or a confident model
// mistake can make HakiLens more careful, never less. Pure and unit tested.

export type Urgency = "low" | "medium" | "high";
const RANK: Record<Urgency, number> = { low: 0, medium: 1, high: 2 };

export function maxUrgency(a: Urgency, b: Urgency): Urgency {
  return RANK[a] >= RANK[b] ? a : b;
}

/**
 * Final triage urgency: the higher of the AI's and the rule's. When the rule raises it, the reason
 * says so, so the officer sees which part decided.
 */
export function urgencyWithFloor(ai: { urgency: Urgency; reason: string }, rule: { urgency: Urgency; reason: string }): { urgency: Urgency; reason: string; raisedByRule: boolean } {
  const final = maxUrgency(ai.urgency, rule.urgency);
  if (final !== ai.urgency) return { urgency: final, reason: `${rule.reason} The AI suggested ${ai.urgency}; the rule floor raised it.`, raisedByRule: true };
  return { urgency: final, reason: ai.reason, raisedByRule: false };
}
