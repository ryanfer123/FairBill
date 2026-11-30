import type { Case, Row } from './api';
import type { ReviewTool } from './workflow-tools';
import model from './bill-check-model.json';

type Location = { documentId: string; rowId: string; page: number; line: number };
export type BillSuggestion = {
  tool?: ReviewTool;
  features: [number, number, number, number];
  action: { type: 'finding'; id: string } | { type: 'row'; location: Location };
  title: string;
  detail: string;
  label: string;
};

export const billCheckWeights = model.findings;

export function rankBillSuggestions(candidates: BillSuggestion[]) {
  let bestIndex = -1;
  let bestScore = -Infinity;
  for (const [index, candidate] of candidates.entries()) {
    const score = scoreFeatures(candidate.features, billCheckWeights);
    if (score > bestScore) {
      bestScore = score;
      bestIndex = index;
    }
  }
  return bestIndex;
}

function scoreFeatures(features: number[], weights: number[]) {
  return features.reduce((total, value, index) => total + value * (weights[index] ?? 0), 0);
}

function currentFindings(data: Case) {
  const documents = new Map(data.documents.map(doc => [doc.id, doc]));
  return data.findings.filter(finding => finding.status === 'active' && finding.evidence.length > 0 &&
    finding.evidence.every(source => {
      const doc = documents.get(source.document_id);
      return doc?.confirmed && doc.sha256 === source.sha256 && doc.rows.some(row => row.id === source.row_id
        && row.page === source.page && row.line === source.line);
    }));
}

export function supportingDocumentSuggestions(data: Case, preferred?: 'service_record' | 'settlement' | 'policy') {
  if (data.sample || data.revision !== data.investigated_revision || data.documents.some(doc => !doc.confirmed)) return [];
  const present = new Set(data.documents.map(doc => doc.kind));
  const candidates = currentFindings(data).flatMap(finding => {
    const deduction = finding.check === 'settlement' && present.has('settlement');
    const repeated = finding.check === 'duplicates' || finding.check === 'patient_report';
    const kind: 'policy' | 'service_record' | undefined = deduction ? 'policy' : repeated ? 'service_record' : undefined;
    if (!kind || present.has(kind)) return [];
    const count = new Set(finding.evidence.map(source => `${source.document_id}:${source.row_id}`)).size;
    return [{
      kind, findingId: finding.id, question: finding.title,
      title: deduction ? 'Add the policy for this deduction' : 'Add a record of the care received',
      detail: deduction ? 'The insurer’s policy may explain the deduction on your settlement. Look for the matching clause.'
        : 'A dated lab order or care record can help billing explain the charge on your invoice.',
      score: scoreFeatures([Number(deduction), Number(repeated), Math.min(count, 3), Number(kind === preferred)], model.documents),
    }];
  });
  return candidates.sort((first, second) => second.score - first.score)
    .filter((candidate, index, sorted) => sorted.findIndex(other => other.kind === candidate.kind) === index);
}

export function suggestSupportingDocument(data: Case, preferred?: 'service_record' | 'settlement' | 'policy') {
  return supportingDocumentSuggestions(data, preferred)[0];
}

function location(documentId: string, row: Row): Location {
  return { documentId, rowId: row.id, page: row.page, line: row.line };
}

function integer(value: unknown): value is number {
  return typeof value === 'number' && Number.isSafeInteger(value);
}

const reviewTools: ReadonlySet<string> = new Set<ReviewTool>([
  'arithmetic', 'duplicates', 'quantities', 'settlement', 'patient_report',
]);

export function billSuggestions(data: Case): BillSuggestion[] {
  if (data.sample || data.documents.some(doc => !doc.confirmed)) return [];
  const invoices = data.documents.filter(doc => doc.kind === 'invoice');
  if (!invoices.length) return [];

  if (data.investigated_revision === data.revision) {
    return currentFindings(data).slice(0, 24).map((finding): BillSuggestion => {
      const evidence = new Set(finding.evidence.map(source => `${source.document_id}:${source.row_id}`));
      const tool = finding.check === 'line_arithmetic' ? 'arithmetic' : finding.check;
      return {
        tool: reviewTools.has(tool) ? tool as ReviewTool : undefined,
        features: [1, 0, 0, Math.min(evidence.size, 3)],
        action: { type: 'finding', id: finding.id },
        title: finding.title,
        detail: finding.explanation,
        label: 'Open linked evidence',
      };
    });
  }

  // A fresh review must decide whether added evidence closes old questions.
  if (data.history.length) return [];
  const candidates: BillSuggestion[] = [];
  const hasOrders = data.documents.some(doc => doc.kind === 'service_record');
  for (const invoice of invoices) {
    const repeats = new Map<string, Row>();
    for (const row of invoice.rows) {
      if (row.type !== 'charge' || !integer(row.units) || row.units <= 0 || !integer(row.amount)) continue;
      if (integer(row.unit_price) && integer(row.units * row.unit_price) && row.amount !== row.units * row.unit_price) {
        candidates.push({
          tool: 'arithmetic',
          features: [0, 1, 0, 1],
          action: { type: 'row', location: location(invoice.id, row) },
          title: 'Check how this charge adds up',
          detail: `On page ${row.page}, line ${row.line}, the quantity times the listed unit price differs from the line amount. Check for a discount or other adjustment on the invoice.`,
          label: 'Open the charge line',
        });
      }
      if (hasOrders || !row.code?.trim() || !row.service_date?.trim() || !row.reference?.trim() || !row.description.trim()) continue;
      const key = JSON.stringify([row.code, row.service_date, row.reference, row.description, row.units, row.amount]);
      const first = repeats.get(key);
      if (!first) repeats.set(key, row);
      else candidates.push({
        tool: 'duplicates',
        features: [0, 0, 1, 2],
        action: { type: 'row', location: location(invoice.id, row) },
        title: 'Compare two similar charges',
        detail: `Page ${first.page}, line ${first.line} and page ${row.page}, line ${row.line} show the same service, amount and order reference. Check whether both entries belong on the bill.`,
        label: 'Open the repeated line',
      });
    }
  }
  return candidates.slice(0, 24);
}
