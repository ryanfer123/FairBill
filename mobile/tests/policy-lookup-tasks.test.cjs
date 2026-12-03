const assert = require('node:assert/strict');
const { test } = require('node:test');
const { createPolicyLookupTasks, policyTaskLabel, policyTaskStatus } = require(process.env.FAIRBILL_COMPILED_POLICY_TASKS);

const scope = { owner: 'test-user', caseId: 'fictional-case', revision: 4 };
const hospital = 'actrec-navi-mumbai';
const verified = {
  revision: scope.revision,
  status: 'verified',
  checked_at: '2026-12-02T12:00:00Z',
  source: { id: hospital, url: 'https://actrec.gov.in/out-patient-procedure' },
  excerpt: 'Fictional excerpt for testing task state',
};
const response = (result = verified) => ({ phase: 'result', result });

function pendingRead() {
  let finish;
  let signal;
  const wait = new Promise(resolve => { finish = resolve; });
  return {
    read: nextSignal => { signal = nextSignal; return wait; },
    finish,
    get signal() { return signal; },
  };
}

test('a policy check survives leaving the sheet and a second tap does not issue another request', async () => {
  const tasks = createPolicyLookupTasks();
  const reader = pendingRead();
  const phases = [];
  const closeSheet = tasks.subscribe(() => phases.push(tasks.get(scope)?.phase));
  const request = tasks.start(scope, hospital, reader.read);
  assert.deepEqual(phases, ['checking']);
  closeSheet();

  let calls = 0;
  await tasks.start(scope, hospital, async () => { calls += 1; return response(); });
  assert.equal(calls, 0);
  assert.equal(reader.signal.aborted, false);

  reader.finish(response());
  await request;
  assert.deepEqual(phases, ['checking']);
  assert.deepEqual(tasks.get(scope), { hospital, phase: 'result', result: verified });
  assert.equal(policyTaskLabel(tasks.get(scope)), 'View policy result');
  assert.equal(policyTaskStatus(tasks.get(scope)), 'Policy excerpt verified');
});

test('a newer case revision cancels the old read and stale screens cannot replace its result', async () => {
  const tasks = createPolicyLookupTasks();
  const reader = pendingRead();
  const request = tasks.start(scope, hospital, reader.read);
  const current = { ...scope, revision: 5 };
  assert.equal(tasks.get(current), undefined);
  tasks.invalidate(current);
  assert.equal(reader.signal.aborted, true);

  const updated = { ...verified, revision: current.revision };
  await tasks.start(current, hospital, async () => response(updated));
  tasks.invalidate(scope);
  await tasks.start(scope, hospital, async () => response());
  tasks.cancel(scope);
  reader.finish(response());
  await request;
  assert.equal(tasks.get(scope), undefined);
  assert.equal(tasks.get(current).result, updated);
});

test('cancel, case deletion and sign-out discard late results', async () => {
  for (const remove of [tasks => tasks.cancel(scope), tasks => tasks.dropCase(scope.owner, scope.caseId), tasks => tasks.clear()]) {
    const tasks = createPolicyLookupTasks();
    const reader = pendingRead();
    const request = tasks.start(scope, hospital, reader.read);
    remove(tasks);
    reader.finish(response());
    await request;
    assert.equal(reader.signal.aborted, true);
    assert.equal(tasks.get(scope), undefined);
  }
});

test('one case and account cannot read or cancel someone else’s check', async () => {
  const tasks = createPolicyLookupTasks();
  const reader = pendingRead();
  const request = tasks.start(scope, hospital, reader.read);
  for (const unrelated of [{ ...scope, owner: 'other-user' }, { ...scope, caseId: 'other-case' }]) {
    assert.equal(tasks.get(unrelated), undefined);
    tasks.dropCase(unrelated.owner, unrelated.caseId);
  }
  assert.equal(reader.signal.aborted, false);
  reader.finish(response());
  await request;
  assert.equal(tasks.get(scope).phase, 'result');
});

test('network failure and wrong or missing source evidence retry, and a stale case revision asks to reload', async () => {
  const tasks = createPolicyLookupTasks();
  const attempts = [
    [async () => { throw new Error('offline'); }, 'retry'],
    [async () => response({ ...verified, source: { id: 'different-campus' } }), 'retry'],
    [async () => response({ ...verified, excerpt: '' }), 'retry'],
    [async () => response({ ...verified, source: null }), 'retry'],
    [async () => response({ ...verified, revision: 3 }), 'refresh'],
    [async () => ({ phase: 'refresh' }), 'refresh'],
    [async () => response(), 'result'],
  ];
  for (const [read, phase] of attempts) {
    await tasks.start(scope, hospital, read);
    assert.equal(tasks.get(scope).phase, phase);
  }
});

test('unavailable, changed and unreachable sources keep their distinct outcomes', async () => {
  const tasks = createPolicyLookupTasks();
  for (const [status, label] of Object.entries({
    unsupported: 'Hospital policy is unavailable',
    stale: 'Published wording changed',
    failed: 'Source could not be reached',
  })) {
    const outcome = { ...verified, status, excerpt: null, source: status === 'unsupported' ? null : verified.source };
    await tasks.start(scope, hospital, async () => response(outcome));
    assert.equal(tasks.get(scope).result, outcome);
    assert.equal(policyTaskStatus(tasks.get(scope)), label);
  }
});

test('only a verified result for the current scope emits a completion notice', async () => {
  const tasks = createPolicyLookupTasks();
  const completed = [];
  const unsubscribe = tasks.subscribeVerified(item => completed.push(item));
  await tasks.start(scope, hospital, async () => response({ ...verified, status: 'stale' }));
  await tasks.start(scope, hospital, async () => response({ ...verified, revision: 3 }));
  assert.deepEqual(completed, []);

  const reader = pendingRead();
  const request = tasks.start(scope, hospital, reader.read);
  tasks.cancel(scope);
  reader.finish(response());
  await request;
  assert.deepEqual(completed, []);

  await tasks.start(scope, hospital, async () => response());
  assert.deepEqual(completed, [scope]);
  unsubscribe();
  await tasks.start({ ...scope, revision: 5 }, hospital, async () => response({ ...verified, revision: 5 }));
  assert.deepEqual(completed, [scope]);
});
