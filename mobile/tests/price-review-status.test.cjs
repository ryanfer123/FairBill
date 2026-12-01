const assert = require('node:assert/strict');
const { test } = require('node:test');
const { priceReviewStatus } = require(process.env.FAIRBILL_COMPILED_PRICE_REVIEW_STATUS);

const empty = { matches: [], source_unavailable: false };

test('the review and assistant report actual comparisons and source status', () => {
  assert.equal(priceReviewStatus(undefined, false, 0), 'Checking official prices…');
  assert.equal(priceReviewStatus(undefined, true, 0), 'Price lookup unavailable');
  assert.equal(priceReviewStatus(empty, false, 0), 'No verified price match');
  assert.equal(priceReviewStatus({ ...empty, source_unavailable: true }, false, 0), 'Official prices could not be verified');
  assert.equal(priceReviewStatus(empty, false, 1), '1 price comparison');
  assert.equal(priceReviewStatus({ ...empty, matches: [{ result: { findings: [{}] } }] }, false, 1), '2 price comparisons');
});
