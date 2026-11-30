const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { test } = require('node:test');
const { runInNewContext } = require('node:vm');
const ts = require('typescript');

const source = readFileSync(new URL('../src/invoice-ocr-choice.ts', `file://${__filename}`), 'utf8');
const { outputText } = ts.transpileModule(source, {
  compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS },
});
const exportsForTest = {};
runInNewContext(outputText, { exports: exportsForTest });
const { chooseInvoiceText, needsDetailedInvoiceRead, preserveInvoiceColumns } = exportsForTest;

const header = 'Currency: INR\nDescription Qty Rate Amount\n';
const lab = 'Fictional Lab Panel 2 100.00 200.00';
const room = 'Fictional Room 1 600.00 600.00';
const full = `${header}${lab}\n${room}\nGrand Total 800.00`;
const partial = `${header}${lab}\nGrand Total 800.00`;

test('a reconciled fast scan skips the larger model even when the printed unit rate differs', () => {
  assert.equal(needsDetailedInvoiceRead(full), false);
  assert.equal(needsDetailedInvoiceRead(full.replace('2 100.00', '2 90.00')), false);
  assert.equal(needsDetailedInvoiceRead(partial), true);
  assert.equal(needsDetailedInvoiceRead(null), true);
});

test('the detailed read can recover a printed charge while preserving prior money and total', () => {
  assert.equal(chooseInvoiceText(partial, full), full);
  assert.equal(chooseInvoiceText(null, full), full);
  assert.equal(chooseInvoiceText(partial, full.replace('200.00', '230.00').replace('600.00\n', '570.00\n')), partial);
  assert.equal(chooseInvoiceText(partial, full.replace('800.00', '680.00')), partial);
  assert.equal(chooseInvoiceText(partial, full.replace('Fictional Lab Panel', 'Fictional Consultation')), partial);
  assert.equal(chooseInvoiceText(partial, full.replace(room, 'Discount 1 600.00 600.00')), partial);
  assert.equal(chooseInvoiceText(partial, null), partial);
});

test('a second transcription cannot remove an identical repeated entry and replace it with another charge', () => {
  const standard = `${header}${lab}\n${lab}\nGrand Total 1,400.00`;
  const proposed = `${header}${lab}\n${room}\n${room}\nGrand Total 1,400.00`;
  assert.equal(chooseInvoiceText(standard, proposed), standard);
});

test('column separators retain printed names and amounts for common receipt headings', () => {
  const source = 'Currency: INR\nParticulars Units Unit price Line total\nFictional Lab 2 Rs. 80.50 ₹160.50\nGrand Total 160.50';
  assert.equal(preserveInvoiceColumns(source), 'Currency: INR\nParticulars | Units | Unit price | Line total\nFictional Lab | 2 | Rs. 80.50 | ₹160.50\nGrand Total 160.50');
  assert.equal(preserveInvoiceColumns('Description | Amount | Units | Rate\nLab | 300 | 2 | 150'),
    'Description | Amount | Units | Rate\nLab | 300 | 2 | 150');
});

test('a second transcription must identify the currency and a supported charge layout', () => {
  assert.equal(chooseInvoiceText(partial, full.replace('Currency: INR\n', '')), partial);
  assert.equal(chooseInvoiceText(partial, full.replace('INR', 'USD')), partial);
  assert.equal(chooseInvoiceText(partial, full.replace('Rate Amount', 'Rate Total Amount')), partial);
  const fromPhoto = full.replace('Currency: INR', 'Currency INR');
  assert.equal(chooseInvoiceText(partial, fromPhoto), fromPhoto);
  assert.equal(preserveInvoiceColumns(fromPhoto).split('\n')[0], 'Currency: INR');
});
