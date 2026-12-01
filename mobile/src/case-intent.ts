import weights from './case-intent-weights.json';

const stopwords = new Set('a an are as at be by can could do for from get how i is it me my of on or please should that the them these this to was were what when where which who will with would you your'.split(' '));

const model: {
  weights: Record<string, number>;
  centroids: Record<string, Record<string, number>>;
} = weights;

export type Intent = keyof typeof weights.centroids | 'insurance' | 'prices' | 'unknown';
export type CaseGoal = Exclude<Intent, 'unknown'>;
export type StoredCaseGoal = { caseId: string; revision: number; intent: CaseGoal };

export function readStoredCaseGoal(raw: string | null, caseId: string): StoredCaseGoal | undefined {
  if (!raw) return;
  try {
    const value = JSON.parse(raw);
    if (value?.caseId === caseId && typeof value.intent === 'string' && Number.isSafeInteger(value.revision) && value.revision > 0
        && (value.intent === 'insurance' || value.intent === 'prices' || Object.hasOwn(weights.centroids, value.intent))) {
      return { caseId, revision: value.revision, intent: value.intent };
    }
  } catch { /* A corrupt local preference can be replaced with the next selected goal. */ }
}

// These explicit, common billing phrases supplement the trained classifier.
const commonRequests: [RegExp, Intent][] = [
  [/\b(?:charg(?:ed|ing)|bill(?:ed|ing)|count(?:ed|ing))\b.{0,28}\btwice\b/i, 'investigate'],
  [/\b(?:insurance|insurer|tpa)\b.{0,36}\b(?:pay|paid|cover)\s+less\b|\b(?:insurance|insurer|tpa)\s+deductions?\b|\b(?:review|check|explain)\b.{0,36}\bsettlement advice\b/i, 'insurance'],
  [/\b(?:check|compare|review)\s+(?:the\s+)?(?:prices|tariff)\b|\bmrp\b|\bnppa\b|\b(?:medicine|drug|tablets?)\b.{0,42}\b(?:too much|priced high|price ceiling)\b|\bhospital (?:quote|estimate|tariff)\b|\b(?:surgery|procedure|medicine|medication)\b.{0,28}\b(?:costs?|prices?|rates?)\b|\b(?:costs?|prices?|rates?)\b.{0,28}\b(?:surgery|procedure|medicine|medication)\b/i, 'prices'],
  [/\b(?:what|how much)\s+(?:do i|should i|must i)\s+(?:owe|pay)\b/i, 'investigate'],
  [/\b(?:ask|request)\b.{0,55}\bitemi[sz]ed\s+(?:bill|invoice)\b/i, 'letter'],
  [/\b(?:help me )?question (?:this|a|that) charge\b/i, 'investigate'],
];

export function classifyRequest(text: string): { intent: Intent; confidence: number } {
  const request = text.slice(0, 240);
  if (/\b(?:send|forward|submit|upload)\b.{0,32}\b(?:my|this|the)\s+(?:bill|invoice|claim)\b|\b(?:forge|fabricate|fake|falsify)\b/i.test(request)) return { intent: 'unknown', confidence: 0 };
  const intents = new Set(commonRequests.filter(([pattern]) => pattern.test(request)).map(([, intent]) => intent));
  if (intents.size > 1) return { intent: 'unknown', confidence: 0 };
  for (const intent of intents) return { intent, confidence: 1 };
  const words = (request.toLowerCase().match(/[a-z0-9]+/g) ?? []).filter((word) => !stopwords.has(word));
  const features = new Set(words);
  for (const word of words) {
    const padded = `^${word}$`;
    for (let index = 0; index + 3 <= padded.length; index += 1) {
      features.add(`~${padded.slice(index, index + 3)}`);
    }
  }
  const entries = [...features].flatMap((term) => {
    if (!Object.prototype.hasOwnProperty.call(model.weights, term)) return [];
    return [[term, model.weights[term]! * (term.startsWith('~') ? 0.45 : 1)] as const];
  });
  const size = Math.hypot(...entries.map(([, weight]) => weight));
  if (!size) return { intent: 'unknown', confidence: 0 };
  const [best, next] = Object.entries(model.centroids).map(([label, vector]) => ({
    label: label as Intent,
    score: entries.reduce((sum, [term, weight]) => sum + weight * (vector[term] ?? 0), 0) / size,
  })).sort((left, right) => right.score - left.score);
  if (!best || best.score < 0.26 || best.score - (next?.score ?? 0) < 0.045) {
    return { intent: 'unknown', confidence: best?.score ?? 0 };
  }
  return { intent: best.label, confidence: best.score };
}
