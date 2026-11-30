import type { Case, Row } from './api';
import model from './bill-check-model.json';

type Location = { documentId: string; rowId: string; page: number; line: number };
export type BillSuggestion = {
  features: [number, number, number, number];
  action: { type: 'finding'; id: string } | { type: 'row'; location: Location };
  title: string;
  detail: string;
  label: string;
};

export const billCheckWeights = model.weights;

export function rankBillSuggestions(candidates: BillSuggestion[]) {
  let bestIndex = -1;
  let bestScore = -Infinity;
  for (const [index, candidate] of candidates.entries()) {
    const score = candidate.features.reduce((total, value, i) => total + value * (billCheckWeights[i] ?? 0), 0);
    if (score > bestScore) {
      bestScore = score;
      bestIndex = index;
    }
  }
  return bestIndex;
}

function location(documentId: string, row: Row): Location {
  return { documentId, rowId: row.id, page: row.page, line: row.line };
}

function integer(value: unknown): value is number {
  return typeof value === 'number' && Number.isSafeInteger(value);
}

export function billSuggestions(data: Case): BillSuggestion[] {
  if (data.sample || data.documents.some(doc => !doc.confirmed)) return [];
  const invoices = data.documents.filter(doc => doc.kind === 'invoice');
  if (!invoices.length) return [];

  if (data.investigated_revision === data.revision) {
    const documents = new Map(data.documents.map(doc => [doc.id, doc]));
    return data.findings.flatMap((finding): BillSuggestion[] => {
      if (finding.status !== 'active') return [];
      const evidence = new Set(finding.evidence.filter(source => {
        const doc = documents.get(source.document_id);
        return doc?.sha256 === source.sha256 && doc.rows.some(row => row.id === source.row_id
          && row.page === source.page && row.line === source.line);
      }).map(source => `${source.document_id}:${source.row_id}`));
      if (!evidence.size) return [];
      return [{
        features: [1, 0, 0, Math.min(evidence.size, 3)],
        action: { type: 'finding', id: finding.id },
        title: finding.title,
        detail: finding.explanation,
        label: 'Open linked evidence',
      }];
    }).slice(0, 24);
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
