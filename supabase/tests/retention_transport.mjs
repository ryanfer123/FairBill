import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { resolve } from 'node:path';

const require = createRequire(resolve(process.env.FAIRBILL_SQL_TEST_TOOLS ?? '.', 'package.json'));
const { PGlite } = require('@electric-sql/pglite');
const { pgcrypto } = require('@electric-sql/pglite/contrib/pgcrypto');
const db = new PGlite({ extensions: { pgcrypto } });
const migration = await readFile(new URL('../migrations/20261201122554_fairbill_signed_retention.sql', import.meta.url), 'utf8');
const cutover = await readFile(new URL('../migrations/20261201122810_fairbill_cut_over_retention.sql', import.meta.url), 'utf8');
const value = async (sql, params = []) => (await db.query(sql, params)).rows[0]?.value;

try {
  await db.exec(`
    create role anon;
    create role authenticated;
    create role service_role;
    create schema vault;
    create table vault.decrypted_secrets(name text, decrypted_secret text);
    insert into vault.decrypted_secrets values ('fairbill_retention_token','synthetic-test-secret');
    create schema fairbill_private;
    create schema extensions;
    create extension pgcrypto with schema extensions;
    create schema net;
    create table net.request(url text, headers jsonb);
    create function net.http_post(url text, headers jsonb, body jsonb, timeout_milliseconds int)
      returns void language sql as 'insert into net.request values (url, headers)';
    create schema cron;
    create table cron.job(jobid bigint, jobname text, username text, command text);
    insert into cron.job values (1,'fairbill-case-retention',current_user,'old transport'),
      (2,'unrelated-job',current_user,'leave this alone');
    create function cron.alter_job(p_id bigint, command text) returns void language sql
      as 'update cron.job set command = $2 where jobid = $1';
    create function public.fairbill_retention_batch(text) returns jsonb language sql
      as 'select case when $1 = ''synthetic-test-secret'' then ''[]''::jsonb end';
    revoke all on function public.fairbill_retention_batch(text) from public, anon, authenticated;
    grant execute on function public.fairbill_retention_batch(text) to service_role;
  `);
  await db.exec(migration);
  await db.exec(cutover);
  assert.equal(await value("select has_function_privilege('service_role','public.fairbill_retention_batch(text)','EXECUTE') as value"), false);
  assert.equal(await value('select command as value from cron.job where jobid=1'), 'select fairbill_private.enqueue_retention()');
  assert.equal(await value('select command as value from cron.job where jobid=2'), 'leave this alone');
  for (const role of ['anon', 'authenticated', 'service_role']) {
    assert.equal(await value("select has_function_privilege($1,'fairbill_private.enqueue_retention()','EXECUTE') as value", [role]), false);
    assert.equal(await value("select has_function_privilege($1,'public.fairbill_retention_batch_signed(bigint,text)','EXECUTE') as value", [role]),
      role === 'service_role');
  }
  await db.exec('select fairbill_private.enqueue_retention()');
  assert.equal(await value('select url as value from net.request'),
    'https://ehqolzlwsjvnwiervyid.supabase.co/functions/v1/fairbill-retention-signed');
  const headers = await value('select headers as value from net.request');
  assert.deepEqual(Object.keys(headers).sort(), ['Content-Type', 'x-fairbill-retention-proof', 'x-fairbill-retention-slot']);
  assert(!JSON.stringify(headers).includes('synthetic-test-secret'));
  const slot = Number(headers['x-fairbill-retention-slot']);
  const proof = headers['x-fairbill-retention-proof'];
  assert.match(proof, /^[0-9a-f]{64}$/);
  const signed = (minute, signature) => value('select public.fairbill_retention_batch_signed($1,$2) as value', [minute, signature]);
  const sign = (minute) => value("select encode(extensions.hmac('FairBill retention v1:' || $1, 'synthetic-test-secret', 'sha256'),'hex') as value", [minute]);
  assert.equal(await signed(slot, 'a'.repeat(64)), null);
  assert.equal(await signed(slot - 6, await sign(slot - 6)), null);
  assert.equal(await signed(slot + 5, await sign(slot + 5)), null);
  assert.deepEqual(await signed(slot, proof), []);
  assert.equal(await signed(slot, proof), null);
  assert.equal(await signed(slot - 1, await sign(slot - 1)), null);
  console.log('Real pgcrypto signature, credential isolation, caller privileges, expiry and replay protection passed.');
} finally {
  await db.close();
}
