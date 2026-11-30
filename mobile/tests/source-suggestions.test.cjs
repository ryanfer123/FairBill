const assert = require('node:assert/strict');
const { test } = require('node:test');
const { sourceSuggestions } = require(process.env.FAIRBILL_COMPILED_SOURCE_SUGGESTIONS);

const invoice = {
  kind: 'invoice', confirmed: true, pages: ['Tata Memorial Hospital, Parel'],
  rows: [{ type: 'charge', code: 'A002', service_date: '2026-11-12', units: 1, amount: 20000, unit_price: 20000 }],
};
const settlement = { kind: 'settlement', confirmed: true, pages: ['Fictional settlement'], rows: [] };
const policy = { kind: 'policy', confirmed: true, pages: ['UIN: NIAHLIP25040V102425'], rows: [] };
const deduction = { check: 'settlement', status: 'active' };
function sample(documents, findings = []) {
  return { sample: false, revision: 2, investigated_revision: 2, documents, findings };
}

test('a reviewed case offers sourced pricing, insurance and scheme steps in evidence order', () => {
  const caseData = sample([invoice, settlement, policy], [deduction]);
  const choices = sourceSuggestions(caseData, 'mumbai', true);
  assert.deepEqual(choices.map(choice => choice.tool), ['source_insurance', 'source_tariff', 'source_schemes']);
  assert.deepEqual(choices[0].action, { type: 'insurance', uin: 'NIAHLIP25040V102425' });
  for (const choice of choices) assert.equal(new URL(choice.source).protocol, 'https:');
  assert(!choices.some(choice => /eligible for|you owe|saved/i.test(choice.detail)));
});

test('tariff hints require a single matching campus, coded line and supported dates', () => {
  const changes = [
    { pages: ['Tata Memorial Hospital, Parel, ACTREC Kharghar'] },
    { pages: ['Other Hospital, Parel'] },
    { rows: [{ ...invoice.rows[0], service_date: '2026-12-01' }] },
    { rows: [{ ...invoice.rows[0], amount: 99 }] },
  ];
  for (const change of changes) {
    assert(!sourceSuggestions(sample([{ ...invoice, ...change }]), 'mumbai', true).some(x => x.tool === 'source_tariff'));
  }
  assert(!sourceSuggestions(sample([invoice, invoice]), 'mumbai', true).some(x => x.tool === 'source_tariff'));
  assert(!sourceSuggestions(sample([invoice]), 'mumbai', false).some(x => x.tool === 'source_tariff'));
});

test('insurance requests the issued policy and refuses ambiguous or legacy UIN matches', () => {
  const missing = sourceSuggestions(sample([invoice, settlement], [deduction]), 'mumbai', true)[0];
  assert.deepEqual(missing.action, { type: 'intake', kind: 'policy' });
  const mixed = { ...policy, pages: ['NIAHLIP25040V102425 and NIAHLIP25040V082425'] };
  assert.deepEqual(sourceSuggestions(sample([invoice, settlement, mixed], [deduction]), 'mumbai', true)[0].action,
    { type: 'settlement' });
  assert.deepEqual(sourceSuggestions(sample([invoice, settlement, policy], [deduction]), 'mumbai', false)[0].action,
    { type: 'settlement' });
});

test('sample, unconfirmed and stale revisions never enter source ranking', () => {
  const valid = sample([invoice, settlement], [deduction]);
  for (const change of [{ sample: true }, { investigated_revision: 1 }, { documents: [{ ...invoice, confirmed: false }] }]) {
    assert.deepEqual(sourceSuggestions({ ...valid, ...change }, 'mumbai', true), []);
  }
});
