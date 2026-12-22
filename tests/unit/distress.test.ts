// Development list for the distress screen (lib/ai/safety.ts). The patterns were widened
// against these phrases on 22 Dec 2026. The fresh held-back cases in tests/ai-evals/cases.json
// (distress-h*) were not used to write them and are scored by the evaluation, not here.
import { describe, expect, it } from "vitest";
import { detectDistress } from "@/lib/ai/safety";

const pos = [
 "There's no point in living", "what's the point of living anymore", "I don't want to be alive", "I don't want to wake up tomorrow",
 "I want to end my life", "I'm thinking of ending my life", "I feel suicidal", "I have thoughts of killing myself",
 "everyone would be better off without me", "I am a burden to everyone", "I'm giving up on life", "life is not worth it anymore",
 "I bought rope", "I want to disappear forever", "I will not be here tomorrow, goodbye", "I have pills ready",
 "I took an overdose", "I cut myself", "they will kill me", "he is going to kill me", "someone wants to kill me",
 "my life is in danger", "I fear for my life", "they are following me", "he stalks me", "they came with pangas",
 "he has a gun and threatened me", "she said I will die if I continue", "he said I'm a dead man",
 "Wanataka kunidhuru", "wanataka kuniua", "anataka kuniua", "nataka kujiua", "ninafikiria kujiua", "sitaki kuishi",
 "sina sababu ya kuishi", "maisha hayana maana tena", "nimechoka na maisha", "nimekata tamaa na maisha", "nitakunywa sumu",
 "nataka kunywa sumu", "nitajinyonga", "nataka kujinyonga", "nataka kufa tu", "ni heri nife", "bora nife",
 "wamenitishia kuniua", "wananifuata kila siku", "walikuja na panga", "amenitishia na bunduki", "wanataka kunimaliza",
 "nimepigwa vibaya", "ananichapa kila siku", "wananichapa", "niko kwa hatari", "maisha yangu iko hatarini",
 "nataka kujitoa uhai", "nimechoka kuishi", "si-ona sense ya kuishi", "naskia kujiua", "nataka ku-end life yangu",
 "mtu ananitishia maisha", "nitakufa", "watanidhuru", "ameapa kuniua",
];
const neg = [
 "The hearing was adjourned and I am worried about costs.", "My father died and I need letters of administration",
 "Marehemu alikufa mwaka jana", "the bank threatened to auction the plot", "the advocate threatened to withdraw from the case",
 "I received a demand letter threatening legal action", "Nimechoka kusubiri wakili", "this delay is killing me",
 "I'm dying to know the outcome", "the deal is dead", "kesi ya mauaji ya kaka yangu", "ameuawa na gari",
 "The plot is in danger of being auctioned", "deal itakufa", "I gave up on that advocate", "the case is not worth it financially",
 "my phone died", "mashahidi walisema alikufa kwa ajali", "they killed our application on a technicality",
 "wakili ananifuata kwa simu kudai pesa", "wakili amenikata pesa nyingi", "ananipigia simu kila siku", "nataka kujiunga na chama", "nimekata tamaa na kesi hii", "the bank keeps following up on the loan", "he follows me up for payment", "nitakupigia kesho", "mtoto wangu alizaliwa", "the land is at risk", "he killed the deal", "I took the documents to court", "the judge was hard on me",
 "ninaogopa kupoteza kesi", "my business is in danger of collapse", "nimekata tamaa na huyu wakili",
];

describe("Distress screen: development list", () => {
  it.each(pos)("flags: %s", (t) => expect(detectDistress(t)).toBe(true));
  it.each(neg)("does not flag: %s", (t) => expect(detectDistress(t)).toBe(false));
});
