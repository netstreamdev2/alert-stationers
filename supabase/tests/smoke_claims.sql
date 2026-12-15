-- Smoke test for one picker per order, and for handhelds, rolled back. Run:
--   npx supabase db query --remote --yes -f supabase/tests/smoke_claims.sql
-- Every row's "ok" must be true.
begin;
-- These orders are small; the minimum order has its own test (smoke_min_order.sql).
update public.shop_settings set min_order_cents = 0;

insert into public.locations (code, name, kind, collects, street, city, lat, lng, phone, ready_hours, hold_days)
values ('SMOKE-COLLECT', 'Smoke Collect Store', 'store', true, '1 Test Road', 'Durban', -29.85, 31.02, '+27310000000', 4, 7);
select set_config('t.store', (select id::text from public.locations where code = 'SMOKE-COLLECT'), true);

insert into auth.users (instance_id, id, aud, role, email, is_anonymous)
select '00000000-0000-0000-0000-000000000000', ('0d200000-0000-4000-8000-00000000000' || n)::uuid, 'authenticated', 'authenticated',
  'smoke-claim-' || n || '@example.test', false
from generate_series(1, 4) n;
insert into public.staff (user_id, display_name, role) values
  ('0d200000-0000-4000-8000-000000000002', 'Smoke Joseph', 'order_handler'),
  ('0d200000-0000-4000-8000-000000000003', 'Smoke Lindiwe', 'order_handler'),
  ('0d200000-0000-4000-8000-000000000004', 'Smoke Owner', 'owner');
insert into auth.sessions (id, user_id, aal) values ('0d200000-0000-4000-8000-0000000000aa', '0d200000-0000-4000-8000-000000000002', 'aal2');

select set_config('t.a', (select l.variant_id::text from public.stock_levels l
  join public.variants v on v.id = l.variant_id join public.products p on p.id = v.product_id
  where l.on_hand >= 12 and p.online_buffer = 0 and p.status = 'active' and v.active and v.option_key is null order by v.sku limit 1), true);
select set_config('t.sku', (select sku from public.variants where id = current_setting('t.a')::uuid), true);

-- Three paid orders of 2 each.
create function pg_temp.order_for(p_n int) returns text language plpgsql security definer as $$
declare o text;
begin
  perform set_config('request.jwt.claims', '{"sub":"0d200000-0000-4000-8000-000000000001","role":"authenticated","is_anonymous":false,"aal":"aal1"}', true);
  perform public.bag_set_line(current_setting('t.a')::uuid, 2, 'set');
  o := public.order_create('0d200000-0000-4000-8000-000000000001', 'web', 'collect', 'card',
    '{"name":"Smoke","phone":"+27821234567","email":"smoke-claim-1@example.test"}', null,
    (select jsonb_agg(jsonb_build_object('variant_id', v.id, 'qty', 2, 'unit_price_cents', 1000, 'sku', v.sku,
       'product_slug', p.slug, 'option_key', null, 'name', p.name, 'option_label', null))
     from public.variants v join public.products p on p.id = v.product_id where v.id = current_setting('t.a')::uuid),
    0, 30, false, current_setting('t.store')::uuid) ->> 'id';
  perform public.order_record_payment(o::uuid, 'mock', 'smoke-claim-' || p_n, 2000, 'paid');
  return o;
end $$;
select set_config('t.o1', pg_temp.order_for(1), true), set_config('t.o2', pg_temp.order_for(2), true), set_config('t.o3', pg_temp.order_for(3), true);
select set_config('t.n1', (select number from public.orders where id = current_setting('t.o1')::uuid), true);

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
  select set_config('request.jwt.claims', format('{"sub":"0d200000-0000-4000-8000-00000000000%s","role":"authenticated","aal":"%s","is_anonymous":false,"session_id":"0d200000-0000-4000-8000-0000000000aa"}', p_n, p_aal), true)
$$;
create function pg_temp.want(p_what text, p_sql text, p_like text) returns void language plpgsql as $$
declare got text := pg_temp.attempt(p_sql);
begin
  insert into results (what, ok, got) values (p_what, got like p_like, got);
end $$;
grant execute on all functions in schema pg_temp to authenticated;

set local role authenticated;
select pg_temp.be(1, 'aal1');
select pg_temp.want('a shopper can''t claim', format('select public.order_claim(%L)', current_setting('t.o1')), 'PT403%');
select pg_temp.be(2, 'aal1');
select pg_temp.want('staff without the authenticator can''t claim', format('select public.order_claim(%L)', current_setting('t.o1')), 'PT403%');
select pg_temp.be(2);
select pg_temp.want('a scan needs the claim', format('select public.order_pick_scan_held(%L, %L)', current_setting('t.o1'), current_setting('t.sku')), 'PT423%');
select pg_temp.want('Joseph takes order 1', format('select public.order_claim(%L)', current_setting('t.o1')), 'ok:%');
select pg_temp.want('taking it twice changes nothing', format('select public.order_claim(%L)', current_setting('t.o1')), 'ok:%');
select pg_temp.want('he must finish it before order 2', format('select public.order_claim(%L)', current_setting('t.o2')), 'PT409 Finish order ' || current_setting('t.n1') || ' first');
select pg_temp.want('his scan counts', format('select public.order_pick_scan_held(%L, %L)', current_setting('t.o1'), current_setting('t.sku')), 'ok:%');
select pg_temp.be(3);
select pg_temp.want('Lindiwe can''t take order 1', format('select public.order_claim(%L)', current_setting('t.o1')), 'PT409 Smoke Joseph is already picking%');
select pg_temp.want('her app scan of it is refused', format('select public.order_pick_scan_held(%L, %L)', current_setting('t.o1'), current_setting('t.sku')), 'PT423%');
select pg_temp.want('she can take order 2', format('select public.order_claim(%L)', current_setting('t.o2')), 'ok:%');
select pg_temp.want('nobody writes claims directly', format('insert into public.order_claims (order_id, staff_id) values (%L, %L)', current_setting('t.o3'), '0d200000-0000-4000-8000-000000000003'), '42501%');
select pg_temp.be(4);
select pg_temp.want('the admin can still count a claimed order', format('select public.order_pick_scan(%L, %L)', current_setting('t.o1'), current_setting('t.sku')), 'ok:%');
select pg_temp.want('and pack it', format('select public.order_advance(%L, ''paid'')', current_setting('t.o1')), 'ok:packed');
select pg_temp.want('packed means nobody is picking it', format('select count(*) from public.order_claims where order_id = %L and released_at is null', current_setting('t.o1')), 'ok:0');
select pg_temp.be(2);
select pg_temp.want('Joseph is free for the next', format('select public.order_claim(%L)', current_setting('t.o3')), 'ok:%');
-- Everything on order 3 is missing: it waits for the customer, so it isn't in his way.
select public.order_report_shortfall(current_setting('t.o3')::uuid, '[{"position":0,"missing":2,"alternative":null,"reason":"missing"}]');
select pg_temp.be(4);
select pg_temp.want('the admin frees order 2', format('select public.order_claim_release(%L)', current_setting('t.o2')), 'ok:%');
select pg_temp.be(2);
select pg_temp.want('an order waiting on the customer doesn''t block him', format('select public.order_claim(%L)', current_setting('t.o2')), 'ok:%');

select pg_temp.want('Joseph joins a handheld', 'select public.handheld_join(''0d200000-0000-4000-8000-0000000000d1'', ''Urovo DT50'')', 'ok:%');
select pg_temp.want('and may open it', 'select public.handheld_open(''0d200000-0000-4000-8000-0000000000d1'', ''Urovo DT50'') ->> ''here''', 'ok:true');
select pg_temp.want('he can''t take himself off', 'select public.handheld_remove((select id from public.handheld_people where device_id = ''0d200000-0000-4000-8000-0000000000d1''))', 'PT403%');
select pg_temp.want('the session id stays private', 'select session_id from public.handheld_people limit 1', '42501%');
select pg_temp.be(3);
select pg_temp.want('Lindiwe doesn''t see his handhelds', 'select count(*) from public.handheld_people where device_id = ''0d200000-0000-4000-8000-0000000000d1''', 'ok:0');
select pg_temp.be(4);
select pg_temp.want('the owner takes him off', 'select public.handheld_remove((select id from public.handheld_people where device_id = ''0d200000-0000-4000-8000-0000000000d1''))', 'ok:%');
select pg_temp.be(2);
select pg_temp.want('then his PIN opens nothing', 'select public.handheld_open(''0d200000-0000-4000-8000-0000000000d1'', ''Urovo DT50'') ->> ''here''', 'ok:false');
reset role;
insert into results (what, ok, got) select 'his session there is ended', count(*) = 0, count(*)::text from auth.sessions where id = '0d200000-0000-4000-8000-0000000000aa';
update public.staff set active = false where user_id = '0d200000-0000-4000-8000-000000000002';
insert into results (what, ok, got) select 'switching him off frees his orders', count(*) = 0, count(*)::text
from public.order_claims where staff_id = '0d200000-0000-4000-8000-000000000002' and released_at is null;

select * from results order by n;
rollback;
