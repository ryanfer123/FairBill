const assert = require('node:assert/strict');
const { test } = require('node:test');
const { hospitalDirectory } = require(process.env.FAIRBILL_COMPILED_COVERAGE);
const { hospitalOutreach } = require('../src/hospital-outreach.ts');
const { billingSubject, emailUrl, matchesApprovedDraft, prepareHandoff } = require('../src/outreach-plan.ts');

const letter = { action: 'letter', revision: 8, hash: 'approved-hash', mode: 'Offline', text: 'Please review ₹425 & reply.\nThank you.' };

test('a reviewed mail handoff has one recipient and preserves the approved text', () => {
  const preview = prepareHandoff(letter, ' billing+desk@example.invalid ');
  assert.equal(preview.target, 'billing+desk@example.invalid');
  const url = new URL(emailUrl(preview));
  assert.equal(url.protocol, 'mailto:');
  assert.equal(decodeURIComponent(url.pathname), preview.target);
  assert.deepEqual([...url.searchParams.keys()], ['subject', 'body']);
  assert.equal(url.searchParams.get('subject'), billingSubject);
  assert.equal(url.searchParams.get('body'), letter.text);
  for (const invalid of ['a@b.test,c@d.test', 'a@b.test?cc=c@d.test', 'a@b.test\r\nBcc: c@d.test', 'a@.test']) {
    assert.throws(() => prepareHandoff(letter, invalid), /one billing email/);
  }
});

test('a call review accepts ordinary formatting and rejects dialing controls', () => {
  const script = { ...letter, action: 'call' };
  assert.equal(prepareHandoff(script, '+91 (22) 0000-0000').target, '+912200000000');
  for (const invalid of ['112', '+912200000000,123', '*123#', 'tel:+912200000000', '+912200000000\n']) {
    assert.throws(() => prepareHandoff(script, invalid), /phone number/);
  }
});

test('approval must match the channel, revision, hash and exact wording', () => {
  assert(matchesApprovedDraft(true, letter, { ...letter }));
  assert(!matchesApprovedDraft(false, letter, letter));
  assert(!matchesApprovedDraft(true, undefined, letter));
  for (const change of [{ revision: 9 }, { action: 'call' }, { hash: 'other' }, { text: 'Different wording' }]) {
    assert(!matchesApprovedDraft(true, { ...letter, ...change }, letter));
  }
});

test('published contact entries map to exact campuses and have HTTPS sources', () => {
  const directories = Object.values(hospitalDirectory);
  const ids = new Set(directories.flat().map(hospital => hospital.id));
  for (const [id, entry] of Object.entries(hospitalOutreach)) {
    assert(ids.has(id));
    for (const [kind, contact] of Object.entries(entry)) {
      assert.equal(new URL(contact.source).protocol, 'https:');
      assert(contact.desk);
      assert.equal(prepareHandoff({ ...letter, action: kind === 'email' ? 'letter' : 'call' }, contact.value).target, contact.value);
    }
  }
  assert(directories.every(hospitals => hospitals.some(hospital => hospitalOutreach[hospital.id]?.email)));
  assert.equal(hospitalOutreach['aiims-rpc'].email, undefined);
});
