const assert = require('node:assert/strict');
const { test } = require('node:test');
const { readGuestCharges } = require(process.env.FAIRBILL_COMPILED_GUEST_PHOTO);

const fixture = [
  'FICTIONAL FAIRBILL TEST INVOICE',
  'Currency: INR',
  'Description | Qty | Rate | Amount',
  'Fictional consultation | 1 | 100.00 | 100.00',
  'Fictional lab test 1 150.00 150.00',
  'Fictional lab test 1 150.00 150.00',
  'Grand total: INR 450.00',
  'Patient balance due 750.00',
].join('\n');

test('guest photo extracts the rupee lines and leaves the printed total distinct from their sum', () => {
  const result = readGuestCharges(fixture);
  assert.deepEqual(result, {
    rows: [
      { description: 'Fictional consultation', units: 1, amount: 10000 },
      { description: 'Fictional lab test', units: 1, amount: 15000 },
      { description: 'Fictional lab test', units: 1, amount: 15000 },
    ],
    invoiceTotal: 45000,
  });
});

test('guest photo keeps unclear totals blank and rejects foreign-currency or unstructured reads', () => {
  assert.equal(readGuestCharges(fixture.replace('450.00', '450.00\nBill total: INR 550.00')).invoiceTotal, null);
  assert.equal(readGuestCharges(fixture.replace('Currency: INR', 'Currency: USD')), undefined);
  assert.equal(readGuestCharges(fixture.replace('Description | Qty | Rate | Amount\n', '')), undefined);
  assert.equal(readGuestCharges(null), undefined);
});

test('guest photo avoids truncating or guessing charges beyond the ledger limits', () => {
  const many = fixture.replace('Grand total:', 'Fictional extra charge 1 9 9\n'.repeat(13) + 'Grand total:');
  assert.throws(() => readGuestCharges(many), /up to 15 charges/);
  assert.throws(() => readGuestCharges(fixture.replace('1 | 100.00', '0 | 100.00')), /entered manually/);
});

test('guest photo accepts serial-number tables, rupee headings and a blank unit price', () => {
  const result = readGuestCharges([
    'Fictional inpatient invoice',
    'S.No Description of Charges Qty Rate (₹) Amount (₹)',
    '1 Fictional ward charge (6 days at 500) 1 @ 500 3,500.00',
    '2 Fictional service 2 150.00 300.00',
    '3 Fictional procedure 1 - 0.00',
    'Subtotal 3,800.00',
    'Gross Total ₹ 3,800.00',
    'Advance Paid ₹ 1,500.00',
    'Net Payable ₹ 2,300.00',
  ].join('\n'));
  assert.deepEqual(result, {
    rows: [
      { description: 'Fictional ward charge (6 days at 500)', units: 1, amount: 350000 },
      { description: 'Fictional service', units: 2, amount: 30000 },
      { description: 'Fictional procedure', units: 1, amount: 0 },
    ],
    invoiceTotal: 380000,
  });
});
