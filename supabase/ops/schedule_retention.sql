-- Run in the dedicated hosted project after installing signed retention and
-- deploying the Edge Function that accepts the new proof headers.
select cron.schedule('fairbill-case-retention', '7 * * * *',
  'select fairbill_private.enqueue_retention()');
revoke execute on function public.fairbill_retention_batch(text) from service_role;
