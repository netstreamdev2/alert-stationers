-- Smoke test for collecting at the counter (codes, lookup, hand-over), rolled back. Run:
--   npx supabase db query --remote --yes -f supabase/tests/smoke_collect.sql
-- Every row's "ok" must be true.
begin;
-- These orders are small; the minimum order has its own test (smoke_min_order.sql).
update public.shop_settings set min_order_cents = 0;

-- A known secret for this test, so the code can be checked against @alert/core's original version.
delete from vault.secrets where name = 'collect_code_secret';
select vault.create_secret('test-secret-that-is-at-least-32-characters-long', 'collect_code_secret');

insert into public.locations (code, name, kind, collects, street, city, lat, lng, phone, ready_hours, hold_days)
values ('SMOKE-COLLECT', 'Smoke Collect Store', 'store', true, '1 Test Road', 'Durban', -29.85, 31.02, '+27310000000', 4, 7);
select set_config('t.store', (select id::text from public.locations where code = 'SMOKE-COLLECT'), true);

insert into auth.users (instance_id, id, aud, role, email, is_anonymous)
select '00000000-0000-0000-0000-000000000000', ('0d300000-0000-4000-8000-00000000000' || n)::uuid, 'authenticated', 'authenticated',
  'smoke-collect-' || n || '@example.test', false
from generate_series(1, 4) n;
insert into public.staff (user_id, display_name, role) values
  ('0d300000-0000-4000-8000-000000000002', 'Smoke Joseph', 'order_handler'),
  ('0d300000-0000-4000-8000-000000000003', 'Smoke Lindiwe', 'order_handler');

select set_config('t.a', (select l.variant_id::text from public.stock_levels l
  join public.variants v on v.id = l.variant_id join public.products p on p.id = v.product_id
  where l.on_hand >= 12 and p.online_buffer = 0 and p.status = 'active' and v.active and v.option_key is null order by v.sku limit 1), true);

create function pg_temp.order_for(p_n int) returns text language plpgsql security definer as $$
declare o text;
begin
  perform set_config('request.jwt.claims', '{"sub":"0d300000-0000-4000-8000-000000000001","role":"authenticated","is_anonymous":false,"aal":"aal1"}', true);
  perform public.bag_set_line(current_setting('t.a')::uuid, 2, 'set');
  o := public.order_create('0d300000-0000-4000-8000-000000000001', 'web', 'collect', 'card',
    '{"name":"Thandi Smoke","phone":"+27821234567","email":"smoke-collect-1@example.test"}', null,
    (select jsonb_agg(jsonb_build_object('variant_id', v.id, 'qty', 2, 'unit_price_cents', 1000, 'sku', v.sku,
       'product_slug', p.slug, 'option_key', null, 'name', p.name, 'option_label', null))
     from public.variants v join public.products p on p.id = v.product_id where v.id = current_setting('t.a')::uuid),
    0, 30, false, current_setting('t.store')::uuid) ->> 'id';
  perform public.order_record_payment(o::uuid, 'mock', 'smoke-collect-' || p_n, 2000, 'paid');
  return o;
end $$;
select set_config('t.o', pg_temp.order_for(1), true);
select set_config('t.n', (select number from public.orders where id = current_setting('t.o')::uuid), true);
select set_config('t.code', private.collect_code(current_setting('t.o')::uuid), true);
select set_config('t.wrong', case when current_setting('t.code') = '00000000' then '00000001' else '00000000' end, true);

create temp table results (n int generated always as identity, what text, ok boolean, got text) on commit drop;
grant insert on results to authenticated;
create function pg_temp.attempt(p_sql text) returns text language plpgsql as $$
declare r text;
begin
  execute p_sql into r;
  return 'ok:' || coalesce(r, '');
exception when others then
  return sqlstate || ' ' || sqlerrm;
end $$;
create function pg_temp.be(p_n int, p_aal text default 'aal2') returns void language sql as $$
  select set_config('request.jwt.claims', format('{"sub":"0d300000-0000-4000-8000-00000000000%s","role":"authenticated","aal":"%s","is_anonymous":false}', p_n, p_aal), true)
$$;
create function pg_temp.want(p_what text, p_sql text, p_like text) returns void language plpgsql as $$
declare got text := pg_temp.attempt(p_sql);
begin
  insert into results (what, ok, got) values (p_what, got like p_like, got);
end $$;
grant execute on all functions in schema pg_temp to authenticated;

insert into results (what, ok, got) select 'the same code as before (order one)', private.collect_code('0d3c1a52-7f9e-4b61-9a2b-5c8d7e6f4a31') = '78290585', private.collect_code('0d3c1a52-7f9e-4b61-9a2b-5c8d7e6f4a31');
insert into results (what, ok, got) select 'the same code as before (order two)', private.collect_code('1d3c1a52-7f9e-4b61-9a2b-5c8d7e6f4a31') = '57940383', private.collect_code('1d3c1a52-7f9e-4b61-9a2b-5c8d7e6f4a31');

set local role authenticated;
select pg_temp.be(1, 'aal1');
select pg_temp.want('the shopper sees their code', format('select public.my_collect_code(%L) = %L', current_setting('t.o'), current_setting('t.code')), 'ok:true');
select pg_temp.want('a shopper can''t look codes up', format('select public.collect_lookup(%L)', current_setting('t.code')), 'PT403%');
select pg_temp.want('nor read the attempts', 'select count(*) from public.collect_attempts', '42501%');
select pg_temp.be(2);
select pg_temp.want('staff don''t get someone else''s code', format('select public.my_collect_code(%L)', current_setting('t.o')), 'ok:');
select pg_temp.want('the 8 digits find the order', format('select public.collect_lookup(%L) #>> ''{order,number}''', current_setting('t.code')), 'ok:' || current_setting('t.n'));
select pg_temp.want('with the customer''s name and the store', format('select (public.collect_lookup(%L) -> ''order'') ->> ''name'' || '' / '' || ((public.collect_lookup(%L) -> ''order'') #>> ''{store,name}'')', current_setting('t.code'), current_setting('t.code')), 'ok:Thandi Smoke / Smoke Collect Store');
select pg_temp.want('the QR finds it too', format('select public.collect_lookup(%L) #>> ''{order,status}''', 'ASCOLLECT:' || current_setting('t.n') || ':' || current_setting('t.code')), 'ok:paid');
select pg_temp.want('a QR with the wrong code doesn''t', format('select public.collect_lookup(%L) ->> ''reason''', 'ASCOLLECT:' || current_setting('t.n') || ':' || current_setting('t.wrong')), 'ok:wrong');
select pg_temp.want('not yet packed, so not yet', format('select public.order_hand_over(%L)', current_setting('t.o')), 'PT409 It isn''t packed yet');
reset role;
update public.orders set status = 'packed' where id = current_setting('t.o')::uuid;
set local role authenticated;
select pg_temp.be(2);
select pg_temp.want('staff mark it ready', format('select public.order_advance(%L, ''packed'')', current_setting('t.o')), 'ok:ready');
select pg_temp.want('"Mark collected" without the code is refused', format('select public.order_advance(%L, ''ready'')', current_setting('t.o')), 'PT409 An order is collected by checking%');
select pg_temp.be(3);
select pg_temp.want('Lindiwe can''t hand it over on Joseph''s scan', format('select public.order_hand_over(%L)', current_setting('t.o')), 'PT403 Scan or type%');
select pg_temp.be(2);
select pg_temp.want('Joseph hands it over', format('select public.order_hand_over(%L)', current_setting('t.o')), 'ok:collected');
select pg_temp.want('once only', format('select public.order_hand_over(%L)', current_setting('t.o')), 'PT409 It''s already been collected');
select pg_temp.want('its code says when and who', format('select public.collect_lookup(%L) #>> ''{order,collectedBy}''', 'ASCOLLECT:' || current_setting('t.n') || ':' || current_setting('t.code')), 'ok:Smoke Joseph');
select pg_temp.want('the digits alone no longer find it', format('select public.collect_lookup(%L) ->> ''reason''', current_setting('t.code')), 'ok:wrong');
select pg_temp.be(1, 'aal1');
select pg_temp.want('and the shopper''s pass is gone', format('select public.my_collect_code(%L)', current_setting('t.o')), 'ok:');
select pg_temp.be(3);
select pg_temp.want('a typo gets an answer, not an error', 'select public.collect_lookup(''12AB'') ->> ''reason''', 'ok:unreadable');
select pg_temp.attempt(format('select public.collect_lookup(%L)', current_setting('t.wrong'))) from generate_series(1, 7);
select pg_temp.want('the 8th wrong one says none left', format('select public.collect_lookup(%L) ->> ''left''', current_setting('t.wrong')), 'ok:0');
select pg_temp.want('then even a right code waits', format('select public.collect_lookup(%L) ->> ''reason''', 'ASCOLLECT:' || current_setting('t.n') || ':' || current_setting('t.code')), 'ok:locked');
reset role;
insert into results (what, ok, got)
select 'the customer is told how to collect', body like '%collection code or QR%', body from public.notifications
where order_id = current_setting('t.o')::uuid and title like '%ready to collect%';
insert into results (what, ok, got)
select 'and that it''s collected', count(*) = 1, count(*)::text from public.notifications
where order_id = current_setting('t.o')::uuid and title like '%is collected%';
insert into results (what, ok, got)
select 'the hand-over is audited', count(*) = 1, count(*)::text from public.audit_log where action = 'order_hand_over' and row_key = current_setting('t.n');

select * from results order by n;
rollback;
