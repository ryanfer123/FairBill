const assert = require('node:assert/strict');
const { test } = require('node:test');
const { cities, readCity } = require(process.env.FAIRBILL_COMPILED_CITIES);
const { coverageQuestions, coverageRoutes, hospitalDirectory } = require(process.env.FAIRBILL_COMPILED_COVERAGE);

test('only the five supported profile cities have source-backed hospital and government routes', () => {
  assert.deepEqual(cities.map(item => item.name), ['Hyderabad', 'Bengaluru', 'Mumbai', 'Chennai', 'New Delhi']);
  for (const { id } of cities) {
    assert.equal(readCity(id), id);
    const hospitals = hospitalDirectory[id];
    assert(hospitals.length >= 5);
    assert.equal(new Set(hospitals.map(hospital => hospital.id)).size, hospitals.length);
    assert(hospitals.every(hospital => hospital.next && new URL(hospital.source.url).protocol === 'https:'));
    assert.equal(coverageRoutes(id, {}).length, 2);
    assert(coverageRoutes(id, {}).every(route => !route.priority && new URL(route.source.url).protocol === 'https:'));
  }
  for (const value of ['kolkata', 'Maharashtra', '__proto__', null]) assert.equal(readCity(value), undefined);
});

test('age, verified PM-JAY records and ESI change routes, with unsure kept separate', () => {
  const routes = coverageRoutes('mumbai', { senior: 'yes', ayushman: 'yes', resident: 'no', esi: 'unsure' });
  assert.match(routes[0].title, /Vay Vandana/);
  assert.deepEqual(routes.map(route => route.priority), [true, true, false, false]);
  assert.match(routes.at(-1).title, /Employees/);
  assert(!coverageRoutes('mumbai', { senior: 'no', esi: 'no' }).some(route => /Vandana|Employees/.test(route.title)));
});

test('Delhi government-hospital route only prioritizes a matching set of answers', () => {
  const answers = { delhiResidence: 'yes', delhiIncome: 'yes', govHospital: 'yes' };
  assert.equal(coverageRoutes('new-delhi', answers)[0].title, 'Delhi Arogya Kosh');
  assert.equal(coverageRoutes('new-delhi', { ...answers, govHospital: 'unsure' }).find(route => route.title === 'Delhi Arogya Kosh').priority, false);
  assert(coverageQuestions('new-delhi').some(item => item.id === 'govHospital'));
  assert(!coverageQuestions('chennai').some(item => item.id === 'govHospital'));
});

test('Chennai presents both official documents where published income limits disagree', () => {
  const route = coverageRoutes('chennai', { resident: 'yes' }).find(item => item.title === 'CMCHIS');
  assert(route.secondarySource);
  assert.match(route.detail, /different income limits/);
  assert.doesNotMatch(route.detail, /₹72,000|₹1,20,000/);
});
