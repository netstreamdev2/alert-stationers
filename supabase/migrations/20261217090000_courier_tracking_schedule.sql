-- Courier tracking on a schedule. Every 15 minutes the database calls the store's tracking check
-- (GET /api/v1/courier/poll), which asks The Courier Guy about every live parcel not checked in
-- the last 15 minutes and saves what's new; shoppers' order pages update through Realtime. The
-- courier's webhooks are the quick path; this catches anything they missed.
--
-- Each project points at its own store. The address and the store's CRON_SECRET live in Vault,
-- set outside migrations (they differ per project and the secret never goes in git):
--   select vault.create_secret('https://<store>/api/v1/courier/poll', 'courier_poll_url');
--   select vault.create_secret('<CRON_SECRET>', 'courier_poll_secret');
-- Until both are set, the job does nothing. It only ever calls https, so the secret never
-- travels in the clear.
create extension if not exists pg_net with schema extensions;

create function private.courier_poll() returns bigint
language plpgsql security definer set search_path = '' as $$
declare
  poll_url text;
  secret text;
begin
  select decrypted_secret into poll_url from vault.decrypted_secrets where name = 'courier_poll_url';
  select decrypted_secret into secret from vault.decrypted_secrets where name = 'courier_poll_secret';
  if poll_url is null or poll_url !~ '^https://[A-Za-z0-9.-]+(:[0-9]+)?/api/v1/courier/poll$'
     or secret is null or char_length(secret) < 16 then
    return null;
  end if;
  -- Asynchronous: the request goes out after this returns. Checking 25 parcels can take a while.
  return net.http_get(
    url := poll_url,
    headers := jsonb_build_object('Authorization', 'Bearer ' || secret),
    timeout_milliseconds := 60000
  );
end $$;
revoke execute on function private.courier_poll() from public, anon, authenticated;

select cron.schedule('courier-tracking-check', '*/15 * * * *', 'select private.courier_poll()');
