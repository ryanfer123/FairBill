const assert = require('node:assert/strict');
const test = require('node:test');
const metro = require('../metro.config');

test('Metro uses a CommonJS adapter for the patched decoder without changing other resolutions', () => {
  const fromRouter = { originModulePath: '/node_modules/query-string/index.js', resolveRequest: () => ({ type: 'empty' }) };
  const resolved = metro.resolver.resolveRequest(fromRouter, 'decode-uri-component', 'android');
  assert.equal(resolved.type, 'sourceFile');
  const decode = require(resolved.filePath);
  assert.equal(decode('hospital%20bill%20%26%20%E2%82%B9'), 'hospital bill & ₹');
  assert.deepEqual(metro.resolver.resolveRequest(fromRouter, 'other-module', 'android'), { type: 'empty' });
});
