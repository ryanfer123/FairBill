-- Supabase owns pg_net's ACLs. Queue a short-lived, single-use proof instead
-- of the reusable Vault credential. Keep the credential inside PostgreSQL.
create table fairbill_private.retention_proof_use (
  singleton boolean primary key default true check (singleton),
  last_minute bigint not null
);
alter table fairbill_private.retention_proof_use enable row level security;
revoke all on fairbill_private.retention_proof_use from public, anon, authenticated, service_role;

create function fairbill_private.enqueue_retention()
returns void language plpgsql security invoker set search_path = '' as $$
declare
  credential text;
  slot bigint := floor(extract(epoch from statement_timestamp()) / 60)::bigint;
  proof text;
begin
  select decrypted_secret into credential from vault.decrypted_secrets where name = 'fairbill_retention_token';
  if credential is null then raise exception 'FairBill retention credential is unavailable'; end if;
  proof := pg_catalog.encode(extensions.hmac('FairBill retention v1:' || slot, credential, 'sha256'), 'hex');
  perform net.http_post(
    url := 'https://ehqolzlwsjvnwiervyid.supabase.co/functions/v1/fairbill-retention',
    headers := jsonb_build_object('Content-Type', 'application/json',
      'x-fairbill-retention-slot', slot::text, 'x-fairbill-retention-proof', proof),
    body := '{}'::jsonb, timeout_milliseconds := 30000
  );
end;
$$;
revoke all on function fairbill_private.enqueue_retention() from public, anon, authenticated, service_role;

create function public.fairbill_retention_batch_signed(p_slot bigint, p_proof text)
returns jsonb language plpgsql volatile security definer set search_path = '' as $$
declare
  current_slot bigint := floor(extract(epoch from statement_timestamp()) / 60)::bigint;
  credential text;
  expected text;
begin
  if p_slot is null or p_slot not between current_slot - 4 and current_slot
     or p_proof is null or p_proof !~ '^[0-9a-f]{64}$' then return null; end if;
  select decrypted_secret into credential from vault.decrypted_secrets where name = 'fairbill_retention_token';
  if credential is null then return null; end if;
  expected := pg_catalog.encode(extensions.hmac('FairBill retention v1:' || p_slot, credential, 'sha256'), 'hex');
  -- Compare keyed digests of both candidates so the equality check reveals no
  -- prefix of the usable proof.
  if extensions.hmac(p_proof, credential, 'sha256') <> extensions.hmac(expected, credential, 'sha256') then
    return null;
  end if;

  insert into fairbill_private.retention_proof_use(singleton, last_minute) values (true, p_slot)
    on conflict (singleton) do update set last_minute = excluded.last_minute
    where fairbill_private.retention_proof_use.last_minute < excluded.last_minute;
  if not found then return null; end if;
  return public.fairbill_retention_batch(credential);
end;
$$;
revoke all on function public.fairbill_retention_batch_signed(bigint,text) from public, anon, authenticated;
grant execute on function public.fairbill_retention_batch_signed(bigint,text) to service_role;
