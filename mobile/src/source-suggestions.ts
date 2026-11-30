import type { Case, Kind } from './api';
import { cityInfo, type City } from './india-cities';
import { officialEligibility } from './india-coverage';

export type SourceTool = 'source_tariff' | 'source_insurance' | 'source_schemes';
export const supportedPolicyVersions = ['NIAHLIP25040V082425', 'NIAHLIP25040V102425'] as const;
export type PolicyVersion = typeof supportedPolicyVersions[number];
const newIndiaPolicyDirectory = 'https://www.newindia.co.in/assets/docs/know-more/health/new-india-mediclaim-policy/';
const policySources: Record<PolicyVersion, string> = {
  NIAHLIP25040V082425: `${newIndiaPolicyDirectory}Policy%20Clause%20New%20India%20mediclaim%20%20.pdf`,
  NIAHLIP25040V102425: `${newIndiaPolicyDirectory}PolicyClause_%20NewIndiaMediclaimPolicy.pdf`,
};

type SourceAction = { type: 'tariff' } | { type: 'insurance'; uin: PolicyVersion }
  | { type: 'schemes' } | { type: 'intake'; kind: Kind } | { type: 'settlement' };

export type SourceSuggestion = {
  tool: SourceTool;
  title: string;
  detail: string;
  label: string;
  source?: string;
  action: SourceAction;
};

const supportedCodes = new Set(['A001', 'A002', 'A003', 'A100', 'B001', 'B003']);

export function sourceSuggestions(data: Pick<Case, 'sample' | 'revision' | 'investigated_revision' | 'documents' | 'findings'>,
  city: City | undefined, supportsReview: boolean) {
  if (data.sample || data.revision !== data.investigated_revision || data.documents.some(doc => !doc.confirmed)) return [];
  const invoices = data.documents.filter(doc => doc.kind === 'invoice');
  if (!invoices.length) return [];
  const oneInvoice = invoices.length === 1 ? invoices[0] : undefined;
  const header = oneInvoice?.pages[0]?.slice(0, 3000) ?? '';
  const suggested: SourceSuggestion[] = [];

  const tariff = supportsReview && /\btata\s+memorial\s+(?:centre|center|hospital)\b/i.test(header)
    && /\bparel\b/i.test(header) && !/\b(?:actrec|kharghar|navi\s+mumbai)\b/i.test(header)
    && oneInvoice?.rows.some(row => row.type === 'charge' && supportedCodes.has(row.code.toUpperCase())
      && row.service_date >= '2026-11-01' && row.service_date <= '2026-11-30'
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
    label: 'Review tariff applicability', source: 'https://tmc.gov.in/assets/PDF/SoC.pdf#page=1', action: { type: 'tariff' } });
  if (city) suggested.push({ tool: 'source_schemes', title: `Check health cover in ${cityInfo(city).name}`,
    detail: 'Start with official scheme routes for the city in your profile. Confirm where the patient received care and check the procedure with the scheme desk.',
    label: 'Open scheme guide', source: officialEligibility, action: { type: 'schemes' } });
  if (!hasDeduction && insurance) suggested.push(insurance);
  return suggested;
}
