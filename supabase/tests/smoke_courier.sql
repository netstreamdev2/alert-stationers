-- Smoke test for courier bookings and tracking, rolled back. Run:
--   npx supabase db query --remote --yes -f supabase/tests/smoke_courier.sql
-- Every row's "ok" must be true.
begin;
-- This order is small; the minimum order has its own test (smoke_min_order.sql).
update public.shop_settings set min_order_cents = 0, courier_from_location_id = null;

insert into public.locations (code, name, kind, collects, street, city, lat, lng, phone, ready_hours, hold_days)
values ('SMOKE-SEND', 'Smoke Send Store', 'store', false, '1 Test Road', 'Durban', -29.85, 31.02, '+27310000000', 4, 7);

insert into auth.users (instance_id, id, aud, role, email, is_anonymous)
select '00000000-0000-0000-0000-000000000000', ('0d300000-0000-4000-8000-00000000000' || n)::uuid, 'authenticated', 'authenticated',
  'smoke-courier-' || n || '@example.test', false
from generate_series(1, 3) n;
insert into public.staff (user_id, display_name, role) values ('0d300000-0000-4000-8000-000000000002', 'Smoke Sender', 'order_handler');

select set_config('t.a', (select l.variant_id::text from public.stock_levels l
  join public.variants v on v.id = l.variant_id join public.products p on p.id = v.product_id
  where l.on_hand >= 4 and p.online_buffer = 0 and p.status = 'active' and v.active and v.option_key is null
  order by v.sku limit 1), true);
select set_config('t.sku', (select sku from public.variants where id = current_setting('t.a')::uuid), true);

-- A paid courier order of 2.
create function pg_temp.courier_order() returns text language plpgsql security definer as $$
declare o text;
begin
  perform set_config('request.jwt.claims', '{"sub":"0d300000-0000-4000-8000-000000000001","role":"authenticated","is_anonymous":false,"aal":"aal1"}', true);
  perform public.bag_set_line(current_setting('t.a')::uuid, 2, 'set');
  o := public.order_create('0d300000-0000-4000-8000-000000000001', 'web', 'courier', 'card',
    '{"name":"Smoke","phone":"+27821234567","email":"smoke-courier-1@example.test"}',
    '{"street":"12 Smoke Street","suburb":"Berea","city":"Durban","province":"KwaZulu-Natal","postalCode":"4001"}',
    (select jsonb_agg(jsonb_build_object('variant_id', v.id, 'qty', 2, 'unit_price_cents', 1000, 'sku', v.sku,
       'product_slug', p.slug, 'option_key', null, 'name', p.name, 'option_label', null))
     from public.variants v join public.products p on p.id = v.product_id where v.id = current_setting('t.a')::uuid),
    9900, 30, false) ->> 'id';
  perform public.order_record_payment(o::uuid, 'mock', 'smoke-courier-1', 11900, 'paid');
  return o;
end $$;
select set_config('t.o', pg_temp.courier_order(), true);

create temp table results (n int generated always as identity, what text, ok boolean, got text) on commit drop;
grant insert on results to authenticated, service_role;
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
grant execute on all functions in schema pg_temp to authenticated, service_role;

set local role authenticated;
select pg_temp.be(1, 'aal1');
select pg_temp.want('a shopper can''t book a courier', format('select public.shipment_begin(%L)', current_setting('t.o')), 'PT403%');
select pg_temp.be(2);
select pg_temp.want('not before it''s packed', format('select public.shipment_begin(%L)', current_setting('t.o')), 'PT409 Book the courier once%');
select pg_temp.want('the admin counts it', format('select public.order_pick_scan(%L, %L)', current_setting('t.o'), current_setting('t.sku')), 'ok:%');
select pg_temp.want('both', format('select public.order_pick_scan(%L, %L)', current_setting('t.o'), current_setting('t.sku')), 'ok:%');
select pg_temp.want('weighs the box', format('select public.order_set_parcels(%L, ''[{"lengthCm":30,"widthCm":20,"heightCm":15,"weightGrams":900}]'')', current_setting('t.o')), 'ok:1');
select pg_temp.want('and packs it', format('select public.order_advance(%L, ''paid'')', current_setting('t.o')), 'ok:packed');
select pg_temp.want('no store set to send from', format('select public.shipment_begin(%L)', current_setting('t.o')), 'PT422 Choose the store%');
reset role;
update public.shop_settings set courier_from_location_id = (select id from public.locations where code = 'SMOKE-SEND');
set local role authenticated;
select pg_temp.be(2);
select pg_temp.want('staff start the booking, with the weighed box',
  format('select public.shipment_begin(%L) -> ''parcels'' -> 0 ->> ''weightGrams''', current_setting('t.o')), 'ok:900');
select set_config('t.s', (select id::text from public.shipments where order_id = current_setting('t.o')::uuid), true);
select pg_temp.want('a second press can''t book it twice', format('select public.shipment_begin(%L)', current_setting('t.o')), 'PT409 This order already has%');
select pg_temp.want('staff can''t record the courier''s answer', format('select public.shipment_booked(%L, ''mock'', ''x'', ''x'', ''x'', ''[]'')', current_setting('t.s')), '42501%');
select pg_temp.want('nor write shipments', format('update public.shipments set status = ''delivered'' where id = %L returning 1', current_setting('t.s')), '42501%');
reset role;

set local role service_role;
select public.shipment_booked(current_setting('t.s')::uuid, 'mock', 'MOCK-1', 'TCGSMOKE1', 'Economy', '[{"weightKg":1}]');
select public.shipment_track(current_setting('t.s')::uuid, 'collected',
  '[{"at":"2026-12-16T10:00:00Z","status":"collected","description":"Collected from the store"}]');
reset role;
-- The courier's delivery window, hubs and problems.
set local role service_role;
select public.shipment_track(current_setting('t.s')::uuid, 'failed', '[]',
  '{"etaFrom":"2026-12-22T06:00:00Z","etaTo":"2026-12-23T15:00:00Z","fromHub":"DBN","toHub":"JNB"}');
reset role;
insert into results (what, ok, got) select 'the delivery window and hubs are kept, and a problem flagged',
  eta_from = '2026-12-22T06:00:00Z' and eta_to = '2026-12-23T15:00:00Z' and from_hub = 'DBN' and to_hub = 'JNB' and problem is not null and status = 'collected',
  concat_ws(' ', eta_from, eta_to, from_hub, to_hub, problem) from public.shipments where id = current_setting('t.s')::uuid;
set local role service_role;
select public.shipment_track(current_setting('t.s')::uuid, 'collected', '[]', '{"etaFrom":"2026-12-25T06:00:00Z","etaTo":"2026-12-24T15:00:00Z"}');
reset role;
insert into results (what, ok, got) select 'a back-to-front window is ignored, and the problem clears once it moves',
  eta_from = '2026-12-22T06:00:00Z' and eta_to = '2026-12-23T15:00:00Z' and from_hub = 'DBN' and problem is null,
  concat_ws(' ', eta_from, eta_to, from_hub, problem) from public.shipments where id = current_setting('t.s')::uuid;

-- Many watching, one asking.
set local role service_role;
insert into results (what, ok, got) select 'the first to look asks the courier', r, r::text from public.shipment_claim_ask(current_setting('t.s')::uuid, 120) r;
insert into results (what, ok, got) select 'the next one reads our copy', not r, r::text from public.shipment_claim_ask(current_setting('t.s')::uuid, 120) r;
reset role;
update private.shipment_asks set asked_at = now() - interval '121 seconds' where shipment_id = current_setting('t.s')::uuid;
set local role service_role;
insert into results (what, ok, got) select 'and two minutes later it may be asked again', r, r::text from public.shipment_claim_ask(current_setting('t.s')::uuid, 120) r;
reset role;
set local role authenticated;
select pg_temp.be(1, 'aal1');
select pg_temp.want('a shopper can''t claim an ask', format('select public.shipment_claim_ask(%L, 120)', current_setting('t.s')), '42501%');
select pg_temp.want('nor write tracking', format('select public.shipment_track(%L, ''delivered'', ''[]'')', current_setting('t.s')), '42501%');
reset role;

insert into results (what, ok, got) select 'collected: the order is with the courier', status = 'shipped', status::text from public.orders where id = current_setting('t.o')::uuid;

set local role service_role;
select public.shipment_track(current_setting('t.s')::uuid, 'collected',
  '[{"at":"2026-12-16T10:00:00Z","status":"collected","description":"Collected from the store"}]');
select public.shipment_track(current_setting('t.s')::uuid, 'delivered',
  '[{"at":"2026-12-16T10:00:00Z","status":"collected","description":"Collected from the store"},
    {"at":"2026-12-16T14:00:00Z","status":"out_for_delivery","description":"Out for delivery"},
    {"at":"2026-12-16T16:00:00Z","status":"delivered","description":"Delivered"}]');
select public.shipment_track(current_setting('t.s')::uuid, 'in_transit', '[]');
reset role;
insert into results (what, ok, got) select 'each courier update is kept once', count(*) = 4, count(*)::text from public.shipment_events where shipment_id = current_setting('t.s')::uuid;
insert into results (what, ok, got) select 'delivered: the order steps through to delivered', status = 'delivered', status::text from public.orders where id = current_setting('t.o')::uuid;
insert into results (what, ok, got) select 'with every step in its history', count(*) = 3, string_agg(status::text, ',' order by id)
  from public.order_events where order_id = current_setting('t.o')::uuid and note = 'Update from The Courier Guy';
insert into results (what, ok, got) select 'a late, older update never moves it back', status = 'delivered', status::text from public.shipments where id = current_setting('t.s')::uuid;

set local role authenticated;
select pg_temp.be(1, 'aal1');
select pg_temp.want('the customer sees their tracking', 'select string_agg(tracking_ref, '','') from public.shipments', 'ok:TCGSMOKE1');
select pg_temp.want('and its history', format('select count(*) from public.shipment_events where shipment_id = %L', current_setting('t.s')), 'ok:4');
select pg_temp.be(3, 'aal1');
select pg_temp.want('another shopper sees nothing', 'select count(*) from public.shipments', 'ok:0');
select pg_temp.want('nor its history', 'select count(*) from public.shipment_events', 'ok:0');
reset role;

select * from results order by n;
rollback;
