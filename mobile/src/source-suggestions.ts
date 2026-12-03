import type { Case, Kind } from './api';
import { cities, cityInfo, type City } from './india-cities';
import { hospitalDirectory, stateSchemes } from './india-coverage';
import { policyTaskLabel, policyTaskStatus, type PolicyTask } from './policy-lookup-tasks';

export type SourceTool = 'source_tariff' | 'source_insurance' | 'source_schemes' | 'source_hospital';
export type TreatmentSelection = { city: City; hospital: string };
type SourceCase = Pick<Case, 'sample' | 'revision' | 'investigated_revision' | 'documents' | 'findings'>;
export const supportedPolicyVersions = ['NIAHLIP25040V082425', 'NIAHLIP25040V102425'] as const;
export type PolicyVersion = typeof supportedPolicyVersions[number];
const newIndiaPolicyDirectory = 'https://www.newindia.co.in/assets/docs/know-more/health/new-india-mediclaim-policy/';
const policySources: Record<PolicyVersion, string> = {
  NIAHLIP25040V082425: `${newIndiaPolicyDirectory}Policy%20Clause%20New%20India%20mediclaim%20%20.pdf`,
  NIAHLIP25040V102425: `${newIndiaPolicyDirectory}PolicyClause_%20NewIndiaMediclaimPolicy.pdf`,
};

type SourceAction = { type: 'tariff' } | { type: 'insurance'; uin: PolicyVersion }
  | { type: 'schemes'; city: City; hospital?: string }
  | ({ type: 'hospital' } & TreatmentSelection) | { type: 'intake'; kind: Kind } | { type: 'settlement' };

export type SourceSuggestion = {
  tool: SourceTool;
  title: string;
  detail: string;
  label: string;
  source?: string;
  sourceLabel?: string;
  action: SourceAction;
};

const supportedCodes = new Set(['A001', 'A002', 'A003', 'A100', 'B001', 'B003']);
const procedureCodes = new Set(['N101', 'N102', 'N108', 'N113', 'N117', 'O126', 'O127', 'O151', 'O161',
  'O162', 'O163', 'O164', 'O165', 'O167', 'O179', 'O180', 'O181']);

export function canSuggestSources(data: SourceCase) {
  return !data.sample && data.revision === data.investigated_revision
    && data.documents.every(doc => doc.confirmed) && data.documents.some(doc => doc.kind === 'invoice');
}

function normaliseHeader(text: string) {
  return text.toLowerCase().replace(/[’']/g, '').replace(/[^a-z0-9]+/g, ' ').trim();
}

export function hospitalFromBillHeader(data: SourceCase): TreatmentSelection | undefined {
  if (!canSuggestSources(data)) return;
  const invoices = data.documents.filter(doc => doc.kind === 'invoice');
  if (invoices.length !== 1) return;

  const topLines = invoices[0]?.pages[0]?.slice(0, 1800).split(/\r?\n/)
    .map(normaliseHeader).filter(Boolean).slice(0, 8) ?? [];
  const header = topLines.join(' ');
  const matches: TreatmentSelection[] = [];
  for (const { id: city } of cities) {
    for (const hospital of hospitalDirectory[city]) {
      const name = normaliseHeader(hospital.name);
      const exactName = topLines.some(line => ` ${line} `.includes(` ${name} `));
      const actrec = hospital.id === 'actrec' && topLines.some(line => /\bactrec\b/.test(line))
        && /\b(?:kharghar|navi mumbai)\b/.test(header);
      if (exactName || actrec) matches.push({ city, hospital: hospital.id });
    }
  }
  return matches.length === 1 ? matches[0] : undefined;
}

export function treatmentForPolicy(policyId: string): TreatmentSelection | undefined {
  for (const { id: city } of cities) {
    const campus = hospitalDirectory[city].find(item => item.policyId === policyId);
    if (campus) return { city, hospital: campus.id };
  }
}

export function sourceSuggestions(data: SourceCase, preferredCity: City | undefined, supportsReview: boolean,
  treatment?: TreatmentSelection, priceChecks = false, policyTask?: PolicyTask): SourceSuggestion[] {
  if (!canSuggestSources(data)) return [];
  const invoices = data.documents.filter(doc => doc.kind === 'invoice');
  const city = treatment?.city ?? preferredCity;
  const campus = treatment && hospitalDirectory[treatment.city].find(item => item.id === treatment.hospital);
  const oneInvoice = invoices.length === 1 ? invoices[0] : undefined;
  const header = oneInvoice?.pages[0]?.slice(0, 3000) ?? '';
  const suggested: SourceSuggestion[] = [];

  const tariff = supportsReview && (!treatment || campus?.id === 'tata-parel') && /\btata\s+memorial\s+(?:centre|center|hospital)\b/i.test(header)
    && /\bparel\b/i.test(header) && !/\b(?:actrec|kharghar|navi\s+mumbai)\b/i.test(header)
    && oneInvoice?.rows.some(row => row.type === 'charge'
      && (supportedCodes.has(row.code.toUpperCase()) || (priceChecks && row.units === 1 && procedureCodes.has(row.code.toUpperCase())))
      && row.service_date >= '2026-11-01' && row.service_date <= (priceChecks ? '2026-12-01' : '2026-11-30')
      && row.units != null && row.unit_price != null && row.amount === row.units * row.unit_price && row.received !== false);

  const policies = data.documents.filter(doc => doc.kind === 'policy');
  const settlements = data.documents.filter(doc => doc.kind === 'settlement');
  const hasDeduction = data.findings.some(finding => finding.check === 'settlement' && finding.status === 'active');
  const policyText = policies.length === 1 ? policies[0]?.pages.join('\n') ?? '' : '';
  const matches = supportedPolicyVersions.filter(uin => new RegExp(`\\b${uin}\\b`, 'i').test(policyText));
  const uin = matches.length === 1 ? matches[0] : undefined;
  const insurance: SourceSuggestion | undefined = settlements.length > 0 ? {
    tool: 'source_insurance', title: 'Check an insurance deduction',
    detail: uin && supportsReview && settlements.length === 1 && oneInvoice
      ? 'A supported New India Mediclaim version appears on the policy. Confirm the UIN, dates and endorsements before checking clause 3.2.'
      : policies.length ? 'Compare the settlement with the issued policy and ask the insurer for the exact clause behind any deduction.'
        : 'The case has a settlement statement. Add the issued policy and its schedule to check what the insurer applied.',
    label: uin && supportsReview && settlements.length === 1 && oneInvoice ? 'Review policy applicability'
      : policies.length ? 'Open settlement evidence' : 'Add issued policy',
    source: uin ? policySources[uin] : undefined,
    action: uin && supportsReview && settlements.length === 1 && oneInvoice ? { type: 'insurance', uin }
      : policies.length ? { type: 'settlement' } : { type: 'intake', kind: 'policy' },
  } : undefined;
  if (hasDeduction && insurance) suggested.push(insurance);
  if (tariff) suggested.push({ tool: 'source_tariff', title: 'Check published hospital rates',
    detail: 'The invoice may match a supported Tata Memorial Parel tariff line. Confirm the campus, category, and service dates before comparing.',
    label: 'Review tariff applicability', source: 'https://tmc.gov.in/assets/PDF/SoC.pdf', action: { type: 'tariff' } });
  const policyTreatment = policyTask && treatmentForPolicy(policyTask.hospital);
  const policyCampus = policyTreatment && hospitalDirectory[policyTreatment.city].find(item => item.id === policyTreatment.hospital);
  if (policyTask && policyTreatment && policyCampus) suggested.unshift({
    tool: 'source_hospital', title: `Assistance policy at ${policyCampus.name}`,
    detail: policyTaskStatus(policyTask), label: policyTaskLabel(policyTask),
    action: { type: 'hospital', ...policyTreatment },
  });
  else if (treatment && campus) suggested.push({
    tool: 'source_hospital', title: `Ask about help paying at ${campus.name}`,
    detail: campus.next, label: 'Open hospital assistance',
    source: campus.source.url, sourceLabel: campus.source.title,
    action: { type: 'hospital', city: treatment.city, hospital: campus.id },
  });
  if (city) {
    const scheme = stateSchemes[city];
    suggested.push({ tool: 'source_schemes', title: `Check ${scheme.title}`,
      detail: treatment
        ? `Ask ${campus ? campus.name : 'the treating hospital'} to verify the patient’s record, the exact procedure and cashless approval.`
        : `Starting with ${cityInfo(city).name} from your profile. Confirm the treatment city and ask the hospital which scheme applies.`,
      label: 'Open scheme guide', source: scheme.source.url, sourceLabel: scheme.source.title,
      action: { type: 'schemes', city, hospital: campus?.id },
    });
  }
  if (!hasDeduction && insurance) suggested.push(insurance);
  return suggested;
}
