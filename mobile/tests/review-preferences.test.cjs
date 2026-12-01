const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { resolve } = require('node:path');
const { test } = require('node:test');
const { runInNewContext } = require('node:vm');
const { createHash } = require('node:crypto');
const ts = require('typescript');

function load(name, dependencies, environment = {}) {
  const source = readFileSync(resolve(__dirname, '../src', name), 'utf8');
  const { outputText } = ts.transpileModule(source, {
    compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS },
  });
  const exports = {};
  runInNewContext(outputText, { exports, require: key => dependencies[key], ...environment });
  return exports;
}

test('coverage profile computes the 70+ route on the birthday and rejects invalid dates', () => {
  const { ageFromBirthday, formatBirthday } = load('coverage-profile.ts', {});
  assert.equal(formatBirthday('12101956'), '12/10/1956');
  assert.equal(ageFromBirthday('12/10/1956', new Date(2026, 9, 11)), 69);
  assert.equal(ageFromBirthday('12/10/1956', new Date(2026, 9, 12)), 70);
  assert.equal(ageFromBirthday('29/02/1957', new Date(2026, 9, 12)), undefined);
  assert.equal(ageFromBirthday('31/11/1956', new Date(2026, 9, 12)), undefined);
  assert.equal(ageFromBirthday('15/10/2026', new Date(2026, 9, 12)), undefined);
});

test('optional coverage details stay in account-scoped device storage and can be cleared', async () => {
  const storage = new Map();
  const profile = load('coverage-profile.ts', { 'expo-secure-store': {
    getItemAsync: async key => storage.get(key),
    setItemAsync: async (key, value) => storage.set(key, value),
    deleteItemAsync: async key => storage.delete(key),
  } });
  await profile.saveCoverageProfile('one', { birthday: '01/01/1950', ayushman: 'yes' });
  const details = await profile.loadCoverageProfile('one');
  const answers = profile.coverageProfileAnswers(details);
  assert.equal(answers.senior, 'yes');
  assert.equal(answers.ayushman, 'yes');
  assert.equal(answers.esi, undefined);
  assert.equal((await profile.loadCoverageProfile('two')).birthday, '');
  await profile.saveCoverageProfile('one', { birthday: '' });
  assert.equal(storage.size, 0);
});

test('a confirmation alerts only for a current account and a supported check', async () => {
  const posted = [];
  let owner = 'first';
  const { checkConfirmedBill } = load('review-alerts.ts', {
    './bill-checks': require(process.env.FAIRBILL_COMPILED_BILL_CHECKS),
    './cloud-auth': { accountUser: () => ({ id: owner }) },
    './native-bill-checks': { nativeBillChecks: { postReviewAlert: async (...args) => posted.push(args) } },
    'expo-crypto': {
      CryptoDigestAlgorithm: { SHA256: 'sha256' },
      digestStringAsync: async (algorithm, value) => createHash(algorithm).update(value).digest('hex'),
    },
  });
  const row = { id: 'r', page: 1, line: 1, type: 'charge', units: 2, unit_price: 100, amount: 201 };
  const doc = { id: 'invoice', kind: 'invoice', confirmed: true, rows: [row] };
  const bill = { id: 'bill', revision: 2, documents: [doc], history: [] };
  await checkConfirmedBill(bill, owner);
  await checkConfirmedBill({ ...bill, revision: 3 }, owner);
  assert.equal(posted.length, 2);
  assert.equal(posted[0][0], posted[1][0]);
  assert.equal(posted[0][1], posted[1][1]);
  assert.notEqual(posted[0][2], posted[1][2]);
  assert.match(posted[0][2], /^[a-f\d]{64}$/);
  assert.equal(posted[0][3], 'bill');
  await checkConfirmedBill({ ...bill, documents: [{ ...doc, confirmed: false }] }, owner);
  await checkConfirmedBill({ ...bill, documents: [{ ...doc, rows: [{ ...row, amount: 200 }] }] }, owner);
  await checkConfirmedBill({ ...bill, sample: true }, owner);
  const inFlight = checkConfirmedBill(bill, owner);
  owner = 'second';
  await inFlight;
  assert.equal(posted.length, 2);
});

test('photo upload and OCR use the same resized copy, and cleanup only removes that copy', async () => {
  const deleted = [];
  const read = [];
  const original = 'file:///private/original.jpg';
  const resized = 'file:///private/fairbill-photo.jpg';
  const reader = {
    prepareUpload: async uri => uri === original ? resized : null,
    readImage: async uri => { read.push(uri); return { text: 'Fictional item 2 100 200', skew: 0 }; },
  };
  class File {
    constructor(uri) { this.uri = uri; this.size = 100; }
    delete() { deleted.push(this.uri); }
  }
  const { documentForm } = load('document-picker.ts', {
    'react-native': { Platform: { OS: 'android' } },
    expo: { requireOptionalNativeModule: () => reader },
    'expo-file-system': { File },
    './invoice-ocr-choice': load('invoice-ocr-choice.ts', {}),
  }, { FormData: class {
    entries = new Map();
    append(key, value) { this.entries.set(key, value); }
  } });

  const upload = await documentForm('invoice', 2, { uri: original, type: 'image/jpeg' });
  assert.equal(upload.form.entries.get('file').uri, resized);
  assert.equal(upload.form.entries.get('device_ocr_text'), 'Fictional item 2 100 200');
  assert.deepEqual(read, [resized]);
  upload.release();
  assert.deepEqual(deleted, [resized]);

  const pdf = await documentForm('invoice', 2, { uri: 'file:///private/original.pdf', type: 'application/pdf' });
  assert.equal(pdf.form.entries.get('file').uri, 'file:///private/original.pdf');
  assert.equal(pdf.form.entries.has('device_ocr_text'), false);
  pdf.release();
  assert.deepEqual(deleted, [resized]);
});

for (const choice of [undefined, 'detailed_ocr']) {
  test(`a missing charge uses verified OCR with ${choice ?? 'the default fallback'}`, async () => {
    const uri = 'file:///private/invoice.jpg';
    const before = 'Currency: INR\nDescription Qty Rate Amount\nFictional Lab 2 100 200\nGrand Total 400';
    const after = before.replace('Grand Total', 'Fictional Room 1 200 200\nGrand Total');
    const phases = [];
    const alignments = [];
    const reader = {
      readImage: async (localFile, skew) => {
        alignments.push([localFile, skew]);
        return { text: before, skew: 14 };
      },
      readDetailedImage: async (localFile, skew) => {
        assert.equal(skew, 14);
        assert.equal(localFile, uri);
        return after;
      },
    };
    class File {
      constructor(value) { this.uri = value; this.size = 100; }
    }
    class FormData {
      entries = new Map();
      append(key, value) { this.entries.set(key, value); }
    }
    const menus = [];
    const { documentForm } = load('document-picker.ts', {
      'react-native': { Platform: { OS: 'android', Version: 37 } },
      expo: { requireOptionalNativeModule: () => reader },
      'expo-file-system': { File },
      './device-orchestrator': { chooseDeviceTool: async (tools) => { menus.push([...tools]); return choice; } },
      './invoice-ocr-choice': load('invoice-ocr-choice.ts', {}),
    }, { FormData });

    const upload = await documentForm('invoice', 3, { uri, type: 'image/jpeg' }, stage => phases.push(stage));
    assert.deepEqual(phases, ['reading', 'choosing-reader', 'checking']);
    assert.deepEqual(menus, [['deskew', 'detailed_ocr']]);
    assert.deepEqual(alignments, choice ? [[uri, 0]] : [[uri, 0], [uri, 14]]);
    assert.match(upload.form.entries.get('device_ocr_text'), /Fictional Room \| 1 \| 200 \| 200/);
    assert.equal(upload.form.entries.get('file').uri, uri);
  });
}
