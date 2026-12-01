-- The signed Edge Function must already be deployed before running the cutover.
create or replace function fairbill_private.enqueue_retention()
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
    url := 'https://ehqolzlwsjvnwiervyid.supabase.co/functions/v1/fairbill-retention-signed',
    headers := jsonb_build_object('Content-Type', 'application/json',
      'x-fairbill-retention-slot', slot::text, 'x-fairbill-retention-proof', proof),
    body := '{}'::jsonb, timeout_milliseconds := 30000
  );
end;
$$;
revoke all on function fairbill_private.enqueue_retention() from public, anon, authenticated, service_role;

-- Keep the existing hourly schedule and role. Retire the reusable-token RPC
-- from the Edge Function role once the signed endpoint is ready.
select cron.alter_job(jobid, command := 'select fairbill_private.enqueue_retention()')
  from cron.job where jobname = 'fairbill-case-retention' and username = current_user;
revoke execute on function public.fairbill_retention_batch(text) from service_role;
