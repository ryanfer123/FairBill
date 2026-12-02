const assert = require('node:assert/strict');
const { test } = require('node:test');
const { publishedPricesNeedRecheck, searchPublishedPrices } = require(process.env.FAIRBILL_COMPILED_PUBLISHED_PRICES);

test('CBC search keeps official hospital and lab prices in their published categories', () => {
  const rates = searchPublishedPrices('mumbai', 'CBC test price');
  assert.deepEqual(rates.map(({ provider, amount, setting }) => [provider, amount, setting]), [
    ['Head and Neck Cancer Institute of India', 36000, 'Hospital outpatient tariff'],
    ['Apollo Diagnostics', 36500, 'Lab city price'],
    ['Dr Lal PathLabs', 25000, 'Lab home collection listing'],
  ]);
  assert.equal(new Set(rates.map(entry => entry.source)).size, 3);
  assert(rates.every(({ source, verifiedOn }) => new URL(source).protocol === 'https:' && verifiedOn === '2026-12-02'));
});

test('price search respects the treatment city, aliases and explicitly supported panels', () => {
  assert.deepEqual(searchPublishedPrices('hyderabad', 'full blood count').map(rate => rate.amount), [39500, 25000]);
  assert.deepEqual(searchPublishedPrices('bengaluru', 'apollo cbc').map(rate => rate.amount), [42500]);
  assert.deepEqual(searchPublishedPrices('mumbai', 'glycated haemoglobin').map(rate => rate.amount), [69000, 54000]);
  assert.deepEqual(searchPublishedPrices('mumbai', 'chest xray').map(rate => rate.amount), [60000]);
  assert.deepEqual(searchPublishedPrices('hyderabad', 'HbA1c'), []);
  assert.deepEqual(searchPublishedPrices('mumbai', 'cbc with vitamin D'), []);
  assert.deepEqual(searchPublishedPrices('mumbai', '🧪'), []);
});

test('prices display only within the verification window', () => {
  assert.equal(publishedPricesNeedRecheck('2026-12-01'), true);
  assert.equal(publishedPricesNeedRecheck('2026-12-02'), false);
  assert.equal(publishedPricesNeedRecheck('2026-12-31'), false);
  assert.equal(publishedPricesNeedRecheck('2027-01-01'), true);
});
