const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { test } = require('node:test');
const vm = require('node:vm');
const ts = require('typescript');

function loadAuth(fetch) {
  const source = fs.readFileSync(path.join(__dirname, '../src/cloud-auth.ts'), 'utf8');
  const { outputText } = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  });
  const values = new Map();
  const exports = {};
  vm.runInNewContext(outputText, {
    exports, fetch, Headers, AbortController, setTimeout, clearTimeout,
    require(name) {
      if (name === 'expo-constants') {
        return { default: { expoConfig: { extra: {
          fairbillSupabaseUrl: 'https://mock-auth.invalid', fairbillSupabaseKey: 'fictional-publishable-key',
        } } } };
      }
      if (name === 'expo-secure-store') return {
        getItemAsync: async key => values.get(key),
        setItemAsync: async (key, value) => values.set(key, value),
        deleteItemAsync: async key => values.delete(key),
      };
      if (name === 'expo-linking' || name === 'expo-crypto') return {};
      assert.fail(`Unexpected dependency: ${name}`);
    },
  });
  return exports;
}

test('a failed profile save keeps the session and a retry publishes the confirmed fields', async () => {
  const user = { id: 'fictional-account', email: 'profile@example.invalid', user_metadata: { display_name: 'Before' } };
  const input = { accountId: user.id, name: '  Fictional Name  ', state: ' Maharashtra ', evidence: 'settlement', icon: 'sprout' };
  let attempts = 0;
  const auth = loadAuth(async (url, request) => {
    if (url.endsWith('/verify')) {
      return Response.json({ access_token: 'test-access', refresh_token: 'test-refresh', expires_in: 3600, user });
    }
    assert.equal(url, 'https://mock-auth.invalid/auth/v1/user');
    assert.equal(request.method, 'PUT');
    assert.equal(request.headers.get('Authorization'), 'Bearer test-access');
    const { data } = JSON.parse(request.body);
    assert.deepEqual(data, {
      display_name: 'Fictional Name', home_state: 'Maharashtra', preferred_evidence: 'settlement', profile_icon: 'sprout',
    });
    if (++attempts === 1) throw new Error('Offline');
    return Response.json({ ...user, user_metadata: data });
  });

  await auth.verifySignInCode(user.email, '246810');
  await assert.rejects(auth.updateProfile(input), /Check your connection and retry/);
  assert.equal(auth.accountState(), 'signed-in');
  assert.equal(auth.accountUser().user_metadata.display_name, 'Before');
  assert.equal(auth.readProfileIcon(auth.accountUser().user_metadata.profile_icon), 'default');
  await auth.updateProfile(input);
  assert.equal(auth.accountUser().user_metadata.display_name, 'Fictional Name');
  assert.equal(auth.accountUser().user_metadata.preferred_evidence, 'settlement');
  assert.equal(auth.accountUser().user_metadata.profile_icon, 'sprout');
  assert.equal(attempts, 2);
});

test('profile icon refreshes and resets on the correct account', async () => {
  const accounts = new Map([
    ['first@example.invalid', { id: 'first', email: 'first@example.invalid', user_metadata: {} }],
    ['second@example.invalid', { id: 'second', email: 'second@example.invalid', user_metadata: { profile_icon: 'retired-icon' } }],
  ]);
  let writes = 0;
  const auth = loadAuth(async (url, request) => {
    const payload = JSON.parse(request.body);
    if (url.endsWith('/verify')) {
      const user = accounts.get(payload.email);
      return Response.json({ access_token: user.email, refresh_token: 'test-refresh', expires_in: 3600, user });
    }
    assert.equal(url, 'https://mock-auth.invalid/auth/v1/user');
    const email = request.headers.get('Authorization').split(' ')[1];
    const user = accounts.get(email);
    const updated = { ...user, user_metadata: { ...user.user_metadata, ...payload.data } };
    accounts.set(email, updated);
    writes++;
    return Response.json(updated);
  });
  const choice = { accountId: 'first', name: '', state: '', evidence: 'service_record', icon: 'moon' };
  const activeIcon = () => auth.readProfileIcon(auth.accountUser()?.user_metadata?.profile_icon);
  const observed = [];
  const unsubscribe = auth.listenAccount(() => observed.push(activeIcon()));

  await auth.verifySignInCode('first@example.invalid', '246810');
  assert.equal(activeIcon(), 'default');
  await auth.updateProfile(choice);
  assert.equal(activeIcon(), 'moon');

  await auth.verifySignInCode('second@example.invalid', '246810');
  assert.equal(activeIcon(), 'default');
  await assert.rejects(auth.updateProfile(choice), /Your session changed/);
  assert.equal(writes, 1);
  assert.equal(accounts.get('second@example.invalid').user_metadata.profile_icon, 'retired-icon');

  await auth.verifySignInCode('first@example.invalid', '246810');
  assert.equal(activeIcon(), 'moon');
  await auth.updateProfile({ ...choice, icon: 'default' });
  assert.equal(activeIcon(), 'default');
  assert.deepEqual(observed, ['default', 'moon', 'default', 'moon', 'default']);
  unsubscribe();
});
