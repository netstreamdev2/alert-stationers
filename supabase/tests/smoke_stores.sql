-- Smoke test for collection stores (location_save, location_hours), rolled back. Run:
--   npx supabase db query --remote --yes -f supabase/tests/smoke_stores.sql
begin;

insert into auth.users (instance_id, id, aud, role, email, is_anonymous)
values
  ('00000000-0000-0000-0000-000000000000', '0d110000-0000-4000-8000-000000000001', 'authenticated', 'authenticated', 'smoke-owner@example.test', false),
  ('00000000-0000-0000-0000-000000000000', '0d110000-0000-4000-8000-000000000002', 'authenticated', 'authenticated', 'smoke-packer@example.test', false);
insert into public.staff (user_id, display_name, role) values
  ('0d110000-0000-4000-8000-000000000001', 'Smoke Owner', 'owner'),
  ('0d110000-0000-4000-8000-000000000002', 'Smoke Packer', 'order_handler');

create function pg_temp.attempt(p_sql text) returns text language plpgsql as $$
declare r text;
begin
  execute p_sql into r;
  return 'ok:' || coalesce(r, '');
exception when others then
  return sqlstate || ' ' || sqlerrm;
end $$;
grant execute on all functions in schema pg_temp to authenticated, anon;

-- A fictional test store: weekdays 08:00–17:00, Saturday 08:00–13:00, closed Sunday.
select set_config('t.store', '{"code":"SMOKE-1","name":"Smoke Test Store","active":true,"collects":true,"street":"1 Test Road",
  "suburb":"Testville","city":"Durban","postal_code":"4001","lat":-29.8587,"lng":31.0218,"phone":"+27310000000",
  "collect_note":"Ask at the till.","ready_hours":4,"hold_days":7,"collect_same_hours":true}', true);
select set_config('t.hours', (select jsonb_agg(jsonb_build_object('kind', 'open', 'weekday', d, 'opens', '08:00',
  'closes', case when d = 5 then '13:00' else '17:00' end)) from generate_series(0, 5) d)::text, true);

set local role authenticated;
-- Not signed in as the owner, or without MFA: refused.
set local request.jwt.claims = '{"sub":"0d110000-0000-4000-8000-000000000002","role":"authenticated","aal":"aal2"}';
select set_config('t.packer', pg_temp.attempt(format('select public.location_save(null, %L, %L)', current_setting('t.store'), current_setting('t.hours'))), true);
set local request.jwt.claims = '{"sub":"0d110000-0000-4000-8000-000000000001","role":"authenticated","aal":"aal1"}';
select set_config('t.no_mfa', pg_temp.attempt(format('select public.location_save(null, %L, %L)', current_setting('t.store'), current_setting('t.hours'))), true);

set local request.jwt.claims = '{"sub":"0d110000-0000-4000-8000-000000000001","role":"authenticated","aal":"aal2"}';
-- Collection without hours, without a phone, or outside opening hours: refused.
select set_config('t.no_hours', pg_temp.attempt(format('select public.location_save(null, %L, ''[]'')', current_setting('t.store'))), true);
select set_config('t.no_phone', pg_temp.attempt(format('select public.location_save(null, %L, %L)',
  (current_setting('t.store')::jsonb - 'phone')::text, current_setting('t.hours'))), true);
select set_config('t.outside', pg_temp.attempt(format('select public.location_save(null, %L, %L)',
  (current_setting('t.store')::jsonb || '{"collect_same_hours":false}')::text,
  (current_setting('t.hours')::jsonb || '[{"kind":"collect","weekday":0,"opens":"07:00","closes":"12:00"}]')::text)), true);
select set_config('t.not_sa', pg_temp.attempt(format('select public.location_save(null, %L, %L)',
  (current_setting('t.store')::jsonb || '{"lat":51.5,"lng":-0.1}')::text, current_setting('t.hours'))), true);
-- The real save, then an edit that sets its own collection hours.
select set_config('t.saved', pg_temp.attempt(format('select public.location_save(null, %L, %L)', current_setting('t.store'), current_setting('t.hours'))), true);
select set_config('t.id', substring(current_setting('t.saved') from 4), true);
select set_config('t.edit', pg_temp.attempt(format('select public.location_save(%L, %L, %L)', current_setting('t.id'),
  (current_setting('t.store')::jsonb || '{"collect_same_hours":false,"ready_hours":2}')::text,
  (current_setting('t.hours')::jsonb || '[{"kind":"collect","weekday":0,"opens":"09:00","closes":"16:30"}]')::text)), true);

-- A shopper (signed out) sees the store and its hours.
reset role;
set local role anon;
set local request.jwt.claims = '{"role":"anon"}';
select set_config('t.shopper_sees', (select json_build_object('name', name, 'ready_hours', ready_hours,
  'hours', (select json_agg(json_build_object('kind', kind, 'weekday', weekday, 'opens', opens, 'closes', closes) order by kind, weekday)
            from public.location_hours h where h.location_id = l.id))::text
  from public.locations l where code = 'SMOKE-1'), true);
reset role;

select json_build_object(
  'packer_saves', current_setting('t.packer'),
  'owner_without_mfa', current_setting('t.no_mfa'),
  'collect_without_hours', current_setting('t.no_hours'),
  'collect_without_phone', current_setting('t.no_phone'),
  'collect_outside_opening', current_setting('t.outside'),
  'pin_outside_sa', current_setting('t.not_sa'),
  'saved', current_setting('t.saved'),
  'edit', current_setting('t.edit'),
  'shopper_sees', current_setting('t.shopper_sees')::json,
  'audited', (select json_agg(table_name || ':' || action order by id) from public.audit_log where actor = '0d110000-0000-4000-8000-000000000001')
) as result;

rollback;
