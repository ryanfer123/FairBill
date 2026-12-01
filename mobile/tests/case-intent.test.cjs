const assert = require('node:assert/strict');
const { test } = require('node:test');
const { classifyRequest, readStoredCaseGoal } = require(process.env.FAIRBILL_COMPILED_INTENT);

test('routes common patient goals to reversible workflows', () => {
  for (const [phrase, intent] of [
    ['I think I was charged twice for a blood test', 'investigate'],
    ['Why did insurance pay less?', 'insurance'],
    ['Can you check my final settlement advice?', 'insurance'],
    ['What do I owe now?', 'investigate'],
    ['Can you ask the hospital for an itemised bill?', 'letter'],
    ['Draft a billing letter', 'letter'],
    ['Help me question this charge', 'investigate'],
    ['Compare the medicine price with the MRP', 'prices'],
    ['How much do these surgery costs differ from the hospital estimate?', 'prices'],
    ['Is the procedure price higher than the written quote?', 'prices'],
    ['Does this tablet cost too much?', 'prices'],
    ['Can you compare this with the NPPA ceiling?', 'prices'],
  ]) assert.equal(classifyRequest(phrase).intent, intent, phrase);
});

test('resumes only a supported goal for the same case and omits free-form text', () => {
  const saved = JSON.stringify({ caseId: 'case-a', intent: 'insurance', revision: 4, request: 'patient text' });
  assert.deepEqual(readStoredCaseGoal(saved, 'case-a'), { caseId: 'case-a', intent: 'insurance', revision: 4 });
  assert.equal(readStoredCaseGoal(saved.replace('insurance', 'prices'), 'case-a').intent, 'prices');
  for (const raw of ['{', saved.replace('insurance', 'unknown'), saved.replace('insurance', 'toString'), saved.replace('4', '0')])
    assert.equal(readStoredCaseGoal(raw, 'case-a'), undefined);
  assert.equal(readStoredCaseGoal(saved, 'case-b'), undefined);
});

test('declines an external send or fabricated record request', () => {
  for (const phrase of ['Send this bill to my insurer', 'Forge a billing record', 'Email my grandmother',
    'Explain the insurance deduction and check the prices', 'Send this bill to my insurer and check the MRP']) {
    assert.equal(classifyRequest(phrase).intent, 'unknown', phrase);
  }
});
