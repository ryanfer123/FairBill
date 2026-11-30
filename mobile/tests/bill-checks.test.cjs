const { test } = require('node:test');
const assert = require('node:assert/strict');
const { dirname, join } = require('node:path');
const { billSuggestions, rankBillSuggestions, suggestSupportingDocument } = require(process.env.FAIRBILL_COMPILED_BILL_CHECKS);

function charge(id, fields = {}) {
  return {
    id, page: 1, line: Number(id), type: 'charge', amount: 49000, unit_price: 24500,
    code: 'LAB', service_date: '2026-11-20', reference: 'ORDER', units: 2, description: 'Lab panel',
    ...fields,
  };
}
function snapshot(rows, patch = {}) {
  return {
    sample: false, revision: 3, investigated_revision: null, history: [], findings: [],
    documents: [{ id: 'invoice', kind: 'invoice', sha256: 'source-hash', confirmed: true, rows }],
    ...patch,
  };
}

test('confirmed line math uses paise and points to the exact charge without a savings claim', () => {
  const [suggestion] = billSuggestions(snapshot([charge('1', { amount: 48000 }), charge('2', { unit_price: null })]));
  assert.equal(suggestion.title, 'Check how this charge adds up');
  assert.deepEqual(suggestion.action, { type: 'row', location: { documentId: 'invoice', rowId: '1', page: 1, line: 1 } });
  assert.match(suggestion.detail, /check for a discount/i);
  assert.deepEqual(billSuggestions(snapshot([charge('2', { unit_price: null })])), []);
});

test('repeat suggestions require an exact dated order match and never override a supporting record', () => {
  const rows = [charge('1'), charge('2')];
  assert.match(billSuggestions(snapshot(rows))[0].detail, /line 1 and page 1, line 2/);
  for (const fields of [{ reference: '' }, { reference: 'OTHER' }, { service_date: '' }, { service_date: '2026-11-21' }]) {
    assert.deepEqual(billSuggestions(snapshot([charge('1'), charge('2', fields)])), []);
  }
  const data = snapshot(rows);
  assert.deepEqual(billSuggestions({ ...data, documents: [
    ...data.documents, { id: 'order', kind: 'service_record', confirmed: true, rows: [] },
  ] }), []);
});

test('the local model ranks a line calculation ahead of a possible repeat with a direct source', () => {
  const suggestions = billSuggestions(snapshot([charge('1'), charge('2'), charge('3', { amount: 100 })]));
  assert.equal(suggestions.length, 2);
  assert.equal(suggestions[rankBillSuggestions(suggestions)].title, 'Check how this charge adds up');
});

test('unknown, withdrawn or stale findings cannot become current suggestions', () => {
  const source = { document_id: 'invoice', row_id: '1', sha256: 'source-hash', page: 1, line: 1 };
  const question = { id: 'q', title: 'Billing question', explanation: 'Check the source.', evidence: [source] };
  const data = snapshot([charge('1', { amount: 1 })], { investigated_revision: 3, findings: [
    { ...question, status: 'withdrawn' },
    { ...question, status: 'active', evidence: [{ ...source, sha256: 'old-hash' }] },
    { ...question, status: 'active', evidence: [{ ...source, line: 2 }] },
    { ...question, status: 'active', evidence: [source, { ...source, line: 2 }] },
    { ...question, status: 'active', id: 'confirmed' },
  ] });
  assert.deepEqual(billSuggestions(data).map(s => s.action), [{ type: 'finding', id: 'confirmed' }]);
  assert.deepEqual(billSuggestions({ ...data, investigated_revision: 2, history: [{}] }), []);
  data.documents[0].confirmed = false;
  assert.deepEqual(billSuggestions(data), []);
});

test('document suggestions use preferences only among grounded, missing documents', () => {
  const source = { document_id: 'invoice', row_id: '1', sha256: 'source-hash', page: 1, line: 1 };
  const data = snapshot([charge('1')], { investigated_revision: 3, findings: [
    { id: 'dup', check: 'duplicates', status: 'active', evidence: [source] },
    { id: 'ins', check: 'settlement', status: 'active', evidence: [
      { ...source, document_id: 'statement', sha256: 'statement-hash' },
    ] },
  ] });
  data.documents.push({ id: 'statement', kind: 'settlement', sha256: 'statement-hash', confirmed: true, rows: [charge('1')] });
  assert.equal(suggestSupportingDocument(data, 'policy').kind, 'policy');
  assert.equal(suggestSupportingDocument(data, 'service_record').kind, 'service_record');
  assert.equal(suggestSupportingDocument(data, 'policy').findingId, 'ins');
  data.documents[1].sha256 = 'updated';
  assert.equal(suggestSupportingDocument(data, 'policy').findingId, 'dup');
  data.documents.push({ id: 'record', kind: 'service_record', confirmed: true, rows: [] });
  assert.equal(suggestSupportingDocument(data, 'policy'), undefined);
  assert.equal(suggestSupportingDocument({ ...data, revision: 4 }, 'policy'), undefined);
});

test('device suggestions stay quiet on clean reviews and separate practice cases', () => {
  assert.deepEqual(billSuggestions(snapshot([charge('1')])), []);
  assert.deepEqual(billSuggestions(snapshot([charge('1', { amount: 1 })], { sample: true })), []);
  assert.equal(rankBillSuggestions([]), -1);
});

test('the coordinator receives grounded tool names only and keeps an available fallback first', () => {
  const { reviewMenu } = require(join(dirname(process.env.FAIRBILL_COMPILED_BILL_CHECKS), 'workflow-tools.js'));
  const suggestions = billSuggestions(snapshot([charge('1'), charge('2'), charge('3', { amount: 100 })]));
  assert.deepEqual(reviewMenu(suggestions, rankBillSuggestions(suggestions)), ['arithmetic', 'duplicates']);
  assert.deepEqual(reviewMenu([{ tool: 'duplicates' }, { tool: 'duplicates' }], 1), ['duplicates']);
  assert.deepEqual(reviewMenu([{ tool: 'duplicates' }, {}], 1), []);
  const source = { document_id: 'invoice', row_id: '1', sha256: 'source-hash', page: 1, line: 1 };
  const data = snapshot([charge('1')], { investigated_revision: 3, findings: [
    { id: 'a', check: 'line_arithmetic', status: 'active', evidence: [source] },
    { id: 'd', check: 'duplicates', status: 'active', evidence: [{ ...source, sha256: 'old-hash' }] },
    { id: 't', check: 'tariffs', status: 'active', evidence: [source] },
  ] });
  assert.deepEqual(reviewMenu(billSuggestions(data), 0), ['arithmetic']);
});
