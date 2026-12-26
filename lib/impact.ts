// A transparent impact estimate. Every input is shown and can be changed; the only measured one is
// the complaint volume (config/acc-complaint-mix.json). The rest are assumptions until the user
// study (docs/USER_STUDY.md) measures them.
export type ImpactInputs = {
  complaintsPerQuarter: number;
  minutesWithout: number; // officer time to read, categorise and summarise one complaint by hand
  minutesWith: number; // the same with HakiLens's triage and summary to check
  incompleteShare: number; // 0-1: complaints that need a request for missing information
  incompleteReduction: number; // 0-1: share of those requests avoided by the completeness checks at filing
  daysPerRequest: number; // days a request for information adds to a complaint
  minutesPerRequest: number; // officer time to write and track one request
};

export const DEFAULT_IMPACT: ImpactInputs = {
  complaintsPerQuarter: 147,
  minutesWithout: 25,
  minutesWith: 10,
  incompleteShare: 0.4,
  incompleteReduction: 0.5,
  daysPerRequest: 14,
  minutesPerRequest: 15,
};

export type ImpactResult = {
  complaintsPerYear: number;
  hoursSavedTriage: number;
  requestsAvoided: number;
  hoursSavedRequests: number;
  hoursSaved: number;
  workingDaysSaved: number;
  waitingDaysAvoided: number;
};

export function estimateImpact(i: ImpactInputs): ImpactResult {
  const perYear = i.complaintsPerQuarter * 4;
  const triage = (perYear * Math.max(0, i.minutesWithout - i.minutesWith)) / 60;
  const avoided = perYear * i.incompleteShare * i.incompleteReduction;
  const req = (avoided * i.minutesPerRequest) / 60;
  const hours = triage + req;
  return {
    complaintsPerYear: perYear,
    hoursSavedTriage: triage,
    requestsAvoided: avoided,
    hoursSavedRequests: req,
    hoursSaved: hours,
    workingDaysSaved: hours / 8,
    waitingDaysAvoided: avoided * i.daysPerRequest,
  };
}
