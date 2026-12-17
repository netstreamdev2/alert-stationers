-- Smoke test for delivery pricing, box weights and weight learning, rolled back. Run:
--   npx supabase db query --remote --yes -f supabase/tests/smoke_delivery.sql
-- Every row's "ok" must be true.
begin;
-- These orders are small; the minimum order has its own test (smoke_min_order.sql).
update public.shop_settings set min_order_cents = 0;

insert into auth.users (instance_id, id, aud, role, email, is_anonymous)
select '00000000-0000-0000-0000-000000000000', ('0d400000-0000-4000-8000-00000000000' || n)::uuid, 'authenticated', 'authenticated',
  'smoke-delivery-' || n || '@example.test', n = 4
from generate_series(1, 4) n;
-- 1: a shopper. 2: an order handler. 3: the owner. 4: a guest (anonymous).
insert into public.staff (user_id, display_name, role) values
  ('0d400000-0000-4000-8000-000000000002', 'Smoke Packer', 'order_handler'),
  ('0d400000-0000-4000-8000-000000000003', 'Smoke Owner', 'owner');

-- Two in-stock single-SKU products: one with a guessed weight (learning moves it), one typed in by staff.
select set_config('t.a', (select l.variant_id::text from public.stock_levels l
  join public.variants v on v.id = l.variant_id join public.products p on p.id = v.product_id
  where l.on_hand >= 6 and p.online_buffer = 0 and p.status = 'active' and v.active and v.option_key is null
  order by v.sku limit 1), true);
select set_config('t.b', (select l.variant_id::text from public.stock_levels l
  join public.variants v on v.id = l.variant_id join public.products p on p.id = v.product_id
  where l.on_hand >= 6 and p.online_buffer = 0 and p.status = 'active' and v.active and v.option_key is null
    and v.id <> current_setting('t.a')::uuid
  order by v.sku limit 1), true);
select set_config('t.pa', (select product_id::text from public.variants where id = current_setting('t.a')::uuid), true);
select set_config('t.pb', (select product_id::text from public.variants where id = current_setting('t.b')::uuid), true);
select set_config('t.sku_a', (select sku from public.variants where id = current_setting('t.a')::uuid), true);
select set_config('t.sku_b', (select sku from public.variants where id = current_setting('t.b')::uuid), true);
select set_config('alert.weight_writer', 'on', true);
update public.products set weight_grams = 500, dimensions_mm = '{"l":100,"w":100,"h":50}', weight_source = 'estimate', weight_boxes = 0
where id = current_setting('t.pa')::uuid;
update public.products set weight_grams = 200, dimensions_mm = '{"l":100,"w":50,"h":20}', weight_source = 'staff', weight_boxes = 0
where id = current_setting('t.pb')::uuid;
select set_config('alert.weight_writer', '', true);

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
  select set_config('request.jwt.claims', format('{"sub":"0d400000-0000-4000-8000-00000000000%s","role":"authenticated","aal":"%s","is_anonymous":%s}',
    p_n, p_aal, case when p_n = 4 then 'true' else 'false' end), true)
$$;
create function pg_temp.want(p_what text, p_sql text, p_like text) returns void language plpgsql as $$
declare got text := pg_temp.attempt(p_sql);
begin
  insert into results (what, ok, got) values (p_what, got like p_like, got);
end $$;
-- A courier order for shopper 1: p_qty of SKU a (and SKU b if p_b), with the given delivery.
create function pg_temp.order_for(p_fulfilment text, p_qty int, p_b boolean, p_delivery_cents int, p_delivery jsonb) returns text
language plpgsql security definer as $$
declare o text;
begin
  perform set_config('request.jwt.claims', '{"sub":"0d400000-0000-4000-8000-000000000001","role":"authenticated","is_anonymous":false,"aal":"aal1"}', true);
  perform public.bag_clear();
  perform public.bag_set_line(current_setting('t.a')::uuid, p_qty, 'set');
  if p_b then
    perform public.bag_set_line(current_setting('t.b')::uuid, 1, 'set');
  end if;
  o := public.order_create('0d400000-0000-4000-8000-000000000001', 'web', p_fulfilment, 'card',
    '{"name":"Smoke","phone":"+27821234567","email":"smoke-delivery-1@example.test"}',
    case when p_fulfilment = 'courier' then '{"street":"12 Smoke Street","suburb":"Berea","city":"Durban","province":"KwaZulu-Natal","postalCode":"4001"}'::jsonb end,
    (select jsonb_agg(jsonb_build_object('variant_id', v.id, 'qty', case when v.id = current_setting('t.a')::uuid then p_qty else 1 end,
       'unit_price_cents', 1000, 'sku', v.sku, 'product_slug', p.slug, 'option_key', null, 'name', p.name, 'option_label', null))
     from public.variants v join public.products p on p.id = v.product_id
     where v.id = current_setting('t.a')::uuid or (p_b and v.id = current_setting('t.b')::uuid)),
    p_delivery_cents, 30, false,
    case when p_fulfilment = 'collect' then (select id from public.locations where kind = 'store' and active and collects limit 1) end,
    p_delivery) ->> 'id';
  return o;
end $$;
create function pg_temp.pay(p_order text, p_ref text) returns void language plpgsql security definer as $$
begin
  perform public.order_record_payment(p_order::uuid, 'mock', p_ref,
    (select total_cents from public.orders where id = p_order::uuid), 'paid');
end $$;
grant execute on all functions in schema pg_temp to authenticated, service_role;

-- ─── The owner's settings ───────────────────────────────────────────────────────────────────────
insert into results (what, ok, got)
select 'test defaults: R80, free from R750, two bands, R50 outlying',
  delivery_fee_cents = 8000 and free_delivery_from_cents = 75000 and jsonb_array_length(heavy_bands) = 2 and remote_surcharge_cents = 5000,
  format('%s %s %s %s', delivery_fee_cents, free_delivery_from_cents, heavy_bands, remote_surcharge_cents)
from public.shop_settings;

set local role authenticated;
select pg_temp.be(3);
select pg_temp.want('the owner sets the bands', $q$update public.shop_settings set heavy_bands = '[{"overKg":10,"cents":5000},{"overKg":20.5,"cents":9000}]' returning 1$q$, 'ok:1');
select pg_temp.want('falling weights are refused', $q$update public.shop_settings set heavy_bands = '[{"overKg":20,"cents":5000},{"overKg":10,"cents":9000}]' returning 1$q$, '23514%');
select pg_temp.want('falling amounts are refused', $q$update public.shop_settings set heavy_bands = '[{"overKg":10,"cents":9000},{"overKg":20,"cents":5000}]' returning 1$q$, '23514%');
select pg_temp.want('five bands are refused', $q$update public.shop_settings set heavy_bands = '[{"overKg":1,"cents":1},{"overKg":2,"cents":2},{"overKg":3,"cents":3},{"overKg":4,"cents":4},{"overKg":5,"cents":5}]' returning 1$q$, '23514%');
select pg_temp.want('cents must be whole', $q$update public.shop_settings set heavy_bands = '[{"overKg":10,"cents":50.5}]' returning 1$q$, '23514%');
select pg_temp.want('weights in tenths of a kg', $q$update public.shop_settings set heavy_bands = '[{"overKg":10.25,"cents":5000}]' returning 1$q$, '23514%');
select pg_temp.want('no extra keys', $q$update public.shop_settings set heavy_bands = '[{"overKg":10,"cents":5000,"x":1}]' returning 1$q$, '23514%');
select pg_temp.want('no words for numbers', $q$update public.shop_settings set heavy_bands = '[{"overKg":"10","cents":5000}]' returning 1$q$, '23514%');
select pg_temp.want('no bands at all is fine', $q$update public.shop_settings set heavy_bands = '[]' returning 1$q$, 'ok:1');
select pg_temp.want('never free is fine', $q$update public.shop_settings set free_delivery_from_cents = null returning 1$q$, 'ok:1');
select pg_temp.be(2);
select pg_temp.want('an order handler can''t change delivery prices', $q$update public.shop_settings set delivery_fee_cents = 0 returning 1$q$, 'ok:');
reset role;

-- ─── The order records the delivery's parts ─────────────────────────────────────────────────────
select set_config('t.o1', pg_temp.order_for('courier', 2, true, 18000,
  '{"heavyCents":10000,"remoteCents":0,"shippingKg":16.2,"quoteCents":22084,"quoteService":"Local Priority Parcel","regional":false}'), true);
insert into results (what, ok, got)
select 'the order keeps the whole charge and its parts',
  delivery_cents = 18000 and delivery_heavy_cents = 10000 and delivery_remote_cents = 0 and shipping_kg = 16.2 and total_cents = subtotal_cents + 18000,
  format('%s %s %s %s', delivery_cents, delivery_heavy_cents, delivery_remote_cents, shipping_kg)
from public.orders where id = current_setting('t.o1')::uuid;
insert into results (what, ok, got)
select 'the courier''s price is kept apart', quote_cents = 22084 and quote_service = 'Local Priority Parcel' and regional = false,
  format('%s %s %s', quote_cents, quote_service, regional)
from public.delivery_costs where order_id = current_setting('t.o1')::uuid;
select pg_temp.want('parts can''t come to more than the charge',
  $q$select pg_temp.order_for('courier', 1, false, 8000, '{"heavyCents":5000,"remoteCents":5000}')$q$, 'PT422 The delivery''s parts don''t add up%');
select pg_temp.want('collection has no delivery charge', $q$select pg_temp.order_for('collect', 1, false, 8000, null)$q$, 'PT422 Collection has no delivery charge%');
select pg_temp.want('nor delivery parts', $q$select pg_temp.order_for('collect', 1, false, 0, '{"heavyCents":0}')$q$, 'PT422 Collection has no delivery charge%');
select pg_temp.want('the table refuses a charged collection too',
  format('update public.orders set fulfilment = ''collect'', address = null, collect_location_id = (select id from public.locations where kind = ''store'' limit 1) where id = %L returning 1', current_setting('t.o1')),
  '23514%');

set local role authenticated;
select pg_temp.be(1, 'aal1');
select pg_temp.want('the shopper sees their delivery''s parts',
  format('select delivery_heavy_cents || '' '' || shipping_kg from public.orders where id = %L', current_setting('t.o1')), 'ok:10000 16.2');
select pg_temp.want('but not what the courier charges', 'select count(*) from public.delivery_costs', 'ok:0');
select pg_temp.be(2);
select pg_temp.want('staff do', format('select quote_cents from public.delivery_costs where order_id = %L', current_setting('t.o1')), 'ok:22084');
reset role;

-- ─── Asking the courier is for signed-in shoppers, within a budget ──────────────────────────────
set local role authenticated;
select pg_temp.be(4, 'aal1');
select pg_temp.want('a guest can''t ask the courier', 'select public.delivery_check_quota()', 'PT403%');
select pg_temp.be(1, 'aal1');
select pg_temp.want('a signed-in shopper can', 'select public.delivery_check_quota()', 'ok:');
reset role;

-- ─── Weighing the boxes ─────────────────────────────────────────────────────────────────────────
select pg_temp.pay(current_setting('t.o1'), 'smoke-delivery-1');
set local role authenticated;
select pg_temp.be(1, 'aal1');
select pg_temp.want('a shopper can''t record boxes',
  format('select public.order_set_parcels(%L, ''[{"lengthCm":40,"widthCm":30,"heightCm":25,"weightGrams":1700}]'')', current_setting('t.o1')), 'PT403%');
select pg_temp.be(2, 'aal1');
select pg_temp.want('nor staff without MFA',
  format('select public.order_set_parcels(%L, ''[{"lengthCm":40,"widthCm":30,"heightCm":25,"weightGrams":1700}]'')', current_setting('t.o1')), 'PT403%');
select pg_temp.be(2);
select pg_temp.want('the packer counts the goods', format('select public.order_pick_scan(%L, %L)', current_setting('t.o1'), current_setting('t.sku_a')), 'ok:%');
select pg_temp.want('both of them', format('select public.order_pick_scan(%L, %L)', current_setting('t.o1'), current_setting('t.sku_a')), 'ok:%');
select pg_temp.want('and the other item', format('select public.order_pick_scan(%L, %L)', current_setting('t.o1'), current_setting('t.sku_b')), 'ok:%');
select pg_temp.want('a courier order isn''t packed before its box is weighed',
  format('select public.order_advance(%L, ''paid'')', current_setting('t.o1')), 'PT409 Weigh the box first%');
select pg_temp.want('a box needs every measurement',
  format('select public.order_set_parcels(%L, ''[{"lengthCm":40,"widthCm":30,"weightGrams":1700}]'')', current_setting('t.o1')), 'PT422 Give each box''s height%');
select pg_temp.want('whole centimetres',
  format('select public.order_set_parcels(%L, ''[{"lengthCm":40.5,"widthCm":30,"heightCm":25,"weightGrams":1700}]'')', current_setting('t.o1')), 'PT422 A box''s length%');
select pg_temp.want('a believable weight',
  format('select public.order_set_parcels(%L, ''[{"lengthCm":40,"widthCm":30,"heightCm":25,"weightGrams":5}]'')', current_setting('t.o1')), 'PT422 A box''s weight%');
select pg_temp.want('at least one box', format('select public.order_set_parcels(%L, ''[]'')', current_setting('t.o1')), 'PT422%');
select pg_temp.want('two boxes recorded',
  format('select public.order_set_parcels(%L, ''[{"lengthCm":40,"widthCm":30,"heightCm":25,"weightGrams":1000},{"lengthCm":30,"widthCm":20,"heightCm":15,"weightGrams":500}]'')', current_setting('t.o1')), 'ok:2');
select pg_temp.want('then corrected to one: replaces, never adds',
  format('select public.order_set_parcels(%L, ''[{"lengthCm":40,"widthCm":30,"heightCm":25,"weightGrams":%s}]'')', current_setting('t.o1'),
    -- Two of A really weigh 700 g each (guessed 500), B weighs what staff say, plus 300 g of box.
    1400 + (select weight_grams from public.products where id = current_setting('t.pb')::uuid) + 300),
  'ok:1');
select pg_temp.want('staff see the box', format('select count(*) from public.order_parcels where order_id = %L', current_setting('t.o1')), 'ok:1');
select pg_temp.want('now it packs', format('select public.order_advance(%L, ''paid'')', current_setting('t.o1')), 'ok:packed');
reset role;

-- A's share of the guessed weight is all of it (B is staff-typed), the box says 700 g a unit,
-- so A moves half way: 500 → 600 g.
insert into results (what, ok, got)
select 'the box teaches the guessed weight, half way', weight_grams = 600 and weight_source = 'learned' and weight_boxes = 1,
  format('%s %s %s', weight_grams, weight_source, weight_boxes)
from public.products where id = current_setting('t.pa')::uuid;
insert into results (what, ok, got)
select 'a staff-typed weight is left alone', weight_source = 'staff', weight_source from public.products where id = current_setting('t.pb')::uuid;
insert into results (what, ok, got)
select 'each order teaches once', weights_learned_at is not null, coalesce(weights_learned_at::text, 'null')
from public.orders where id = current_setting('t.o1')::uuid;

set local role authenticated;
select pg_temp.be(2);
select pg_temp.want('a box can be corrected after packing, before booking',
  format('select public.order_set_parcels(%L, ''[{"lengthCm":40,"widthCm":30,"heightCm":25,"weightGrams":2000}]'')', current_setting('t.o1')), 'ok:1');
reset role;
insert into results (what, ok, got)
select 'but it doesn''t teach twice', weight_grams = 600, weight_grams::text from public.products where id = current_setting('t.pa')::uuid;

-- ─── A slip on the scale teaches nothing ────────────────────────────────────────────────────────
select set_config('t.o2', pg_temp.order_for('courier', 1, false, 8000, '{"heavyCents":0,"remoteCents":0,"shippingKg":0.9}'), true);
select pg_temp.pay(current_setting('t.o2'), 'smoke-delivery-2');
set local role authenticated;
select pg_temp.be(2);
select pg_temp.want('counted', format('select public.order_pick_scan(%L, %L)', current_setting('t.o2'), current_setting('t.sku_a')), 'ok:%');
-- 60 kg for one 600 g item: a hundred times off.
select pg_temp.want('weighed (badly)',
  format('select public.order_set_parcels(%L, ''[{"lengthCm":30,"widthCm":20,"heightCm":15,"weightGrams":60000}]'')', current_setting('t.o2')), 'ok:1');
select pg_temp.want('packed', format('select public.order_advance(%L, ''paid'')', current_setting('t.o2')), 'ok:packed');
reset role;
insert into results (what, ok, got)
select 'a box a hundred times off changes nothing', weight_grams = 600 and weight_boxes = 1, format('%s %s', weight_grams, weight_boxes)
from public.products where id = current_setting('t.pa')::uuid;

-- ─── Staff typing a weight makes it theirs ──────────────────────────────────────────────────────
set local role authenticated;
select pg_temp.be(3);
select pg_temp.want('the owner types a weight', format('update public.products set weight_grams = 650 where id = %L returning weight_source', current_setting('t.pa')), 'ok:staff');
select pg_temp.want('saving without changing it keeps the source',
  format('update public.products set name = name where id = %L returning weight_source', current_setting('t.pb')), 'ok:staff');
select pg_temp.want('clearing it clears the source', format('update public.products set weight_grams = null where id = %L returning coalesce(weight_source, ''none'')', current_setting('t.pa')), 'ok:none');
reset role;

-- ─── Collection orders aren't boxed for the courier ─────────────────────────────────────────────
select set_config('t.o3', pg_temp.order_for('collect', 1, false, 0, null), true);
select pg_temp.pay(current_setting('t.o3'), 'smoke-delivery-3');
set local role authenticated;
select pg_temp.be(2);
select pg_temp.want('a collection order has no courier boxes',
  format('select public.order_set_parcels(%L, ''[{"lengthCm":30,"widthCm":20,"heightCm":15,"weightGrams":900}]'')', current_setting('t.o3')), 'PT422 Only courier orders%');
reset role;

-- ─── Booking: the boxes go to the courier, and what it charged is kept ─────────────────────────
insert into public.locations (code, name, kind, collects, street, city, lat, lng, phone, ready_hours, hold_days)
values ('SMOKE-SEND-D', 'Smoke Send Store D', 'store', false, '1 Test Road', 'Durban', -29.85, 31.02, '+27310000000', 4, 7);
update public.shop_settings set courier_from_location_id = (select id from public.locations where code = 'SMOKE-SEND-D');
set local role authenticated;
select pg_temp.be(2);
select pg_temp.want('the booking carries the weighed boxes',
  format('select public.shipment_begin(%L) -> ''parcels'' -> 0 ->> ''weightGrams''', current_setting('t.o1')), 'ok:2000');
select set_config('t.s', (select id::text from public.shipments where order_id = current_setting('t.o1')::uuid), true);
select pg_temp.want('boxes can''t change once the courier is booked',
  format('select public.order_set_parcels(%L, ''[{"lengthCm":40,"widthCm":30,"heightCm":25,"weightGrams":2100}]'')', current_setting('t.o1')), 'PT409 The courier is already booked%');
select pg_temp.want('staff can''t record what the courier charged',
  format('select public.shipment_booked(%L, ''mock'', ''x'', ''x'', ''x'', ''[]'', 1, 1)', current_setting('t.s')), '42501%');
reset role;
set local role service_role;
select public.shipment_booked(current_setting('t.s')::uuid, 'mock', 'MOCK-D1', 'TCGDELIV1', 'Local Priority Parcel', '[{"weightKg":2}]', 14944, 6.04);
reset role;
insert into results (what, ok, got)
select 'the booked cost sits beside the checkout quote', quote_cents = 22084 and booked_cents = 14944 and booked_kg = 6.0,
  format('%s %s %s', quote_cents, booked_cents, booked_kg)
from public.delivery_costs where order_id = current_setting('t.o1')::uuid;

select * from results order by n;
rollback;
