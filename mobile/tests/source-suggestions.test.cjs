const assert = require('node:assert/strict');
const { test } = require('node:test');
const { hospitalFromBillHeader, sourceSuggestions } = require(process.env.FAIRBILL_COMPILED_SOURCE_SUGGESTIONS);

const { hospitalDirectory, stateSchemes } = require(process.env.FAIRBILL_COMPILED_COVERAGE);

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

test('every directory campus has its own sourced assistance and treatment-city scheme action', () => {
  for (const [city, hospitals] of Object.entries(hospitalDirectory)) {
    for (const hospital of hospitals) {
      const treatment = { city, hospital: hospital.id };
      const data = sample([{ ...invoice, pages: [hospital.name] }]);
      assert.deepEqual(hospitalFromBillHeader(data), treatment);
      const choices = sourceSuggestions(data, city === 'chennai' ? 'mumbai' : 'chennai', true, treatment);
      const assistance = choices.find(choice => choice.tool === 'source_hospital');
      assert.equal(assistance.source, hospital.source.url);
      assert.equal(assistance.sourceLabel, hospital.source.title);
      assert.equal(assistance.detail, hospital.next);
      assert.deepEqual(assistance.action, { type: 'hospital', ...treatment });
      const scheme = choices.find(choice => choice.tool === 'source_schemes');
      assert.equal(scheme.source, stateSchemes[city].source.url);
      assert.deepEqual(scheme.action, { type: 'schemes', ...treatment });
    }
  }
});

test('a campus mentioned on a bill remains a hint without patient confirmation', () => {
  const actrec = { ...invoice, pages: ['ADVANCED CENTRE (ACTREC)\nCampus: Kharghar'] };
  const data = sample([actrec]);
  assert.deepEqual(hospitalFromBillHeader(data), { city: 'mumbai', hospital: 'actrec' });
  assert(!sourceSuggestions(data, 'chennai', true).some(x => x.tool === 'source_hospital'));
  assert.equal(sourceSuggestions(data, 'chennai', true)[0].action.city, 'chennai');

  for (const pages of [
    ['Tata Memorial Hospital, Parel\nACTREC, Navi Mumbai'],
    ['Tata Memorial Centre'],
    ['AIIMS New Delhi'],
    ['ACTREC'],
    ['General invoice\n'.repeat(8) + 'Tata Memorial Hospital, Parel'],
  ]) {
    assert.equal(hospitalFromBillHeader(sample([{ ...invoice, pages }])), undefined);
  }
  assert.equal(hospitalFromBillHeader(sample([invoice, actrec])), undefined);
  assert.equal(hospitalFromBillHeader({ ...data, investigated_revision: 1 }), undefined);
});

test('a different or unlisted treatment hospital cannot inherit the Parel tariff', () => {
  for (const hospital of ['actrec', 'other']) {
    const choices = sourceSuggestions(sample([invoice]), 'mumbai', true, { city: 'mumbai', hospital });
    assert(!choices.some(x => x.tool === 'source_tariff'));
    assert.equal(choices.some(x => x.tool === 'source_hospital'), hospital === 'actrec');
  }
});

test('additional surgery and procedure hints require the supporting backend, exact code and one billed service', () => {
  const procedure = { ...invoice.rows[0], code: 'O161', service_date: '2026-12-01', units: 1,
    amount: 1_500_000, unit_price: 1_500_000 };
  const offersPriceCheck = (row, enabled, treatment) => sourceSuggestions(
    sample([{ ...invoice, rows: [row] }]), 'mumbai', true, treatment, enabled,
  ).some(item => item.tool === 'source_tariff');
  assert(offersPriceCheck(procedure, true));
  assert(!offersPriceCheck(procedure, false));
  assert(!offersPriceCheck({ ...procedure, units: 2, amount: 3_000_000 }, true));
  assert(!offersPriceCheck({ ...procedure, service_date: '2026-12-02' }, true));
  assert(!offersPriceCheck(procedure, true, { city: 'mumbai', hospital: 'actrec' }));
});

test('a running policy check offers a scoped hospital action alongside the existing model choices', () => {
  const valid = sample([invoice, settlement], [deduction]);
  const task = { hospital: 'actrec-navi-mumbai', phase: 'checking' };
  const [assistance, ...remaining] = sourceSuggestions(valid, 'chennai', true, undefined, false, task);
  assert.equal(assistance.tool, 'source_hospital');
  assert.equal(assistance.label, 'View policy check');
  assert.deepEqual(assistance.action, { type: 'hospital', city: 'mumbai', hospital: 'actrec' });
  assert(!remaining.some(option => option.tool === 'source_hospital'));
  assert(remaining.some(option => option.tool === 'source_insurance'));
  assert(remaining.some(option => option.action.type === 'schemes' && option.action.city === 'chennai'));

  const completed = { ...task, phase: 'result', result: { status: 'stale' } };
  const [result] = sourceSuggestions(valid, 'chennai', true, undefined, false, completed);
  assert.equal(result.tool, 'source_hospital');
  assert.equal(result.label, 'View policy result');
  assert.equal(result.detail, 'Published wording changed');

  assert.deepEqual(sourceSuggestions({ ...valid, revision: 3 }, 'chennai', true, undefined, false, task), []);
  assert(!sourceSuggestions(valid, 'chennai', true, undefined, false, { ...task, hospital: 'unknown' })
    .some(option => option.tool === 'source_hospital'));
});
