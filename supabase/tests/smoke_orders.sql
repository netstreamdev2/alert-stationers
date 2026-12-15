-- Smoke test for orders and payments, rolled back so it leaves nothing behind. Run:
--   npx supabase db query --remote --yes -f supabase/tests/smoke_orders.sql
begin;
-- These orders are small; the minimum order has its own test (smoke_min_order.sql).
update public.shop_settings set min_order_cents = 0;

-- A fictional collection store for this test (collection orders name one).
insert into public.locations (code, name, kind, collects, street, city, lat, lng, phone, ready_hours, hold_days)
values ('SMOKE-COLLECT', 'Smoke Collect Store', 'store', true, '1 Test Road', 'Durban', -29.85, 31.02, '+27310000000', 4, 7);
select set_config('t.collect_store', (select id::text from public.locations where code = 'SMOKE-COLLECT'), true);

insert into auth.users (instance_id, id, aud, role, email, is_anonymous)
values
  ('00000000-0000-0000-0000-000000000000', '0d0e0000-0000-4000-8000-000000000001', 'authenticated', 'authenticated', 'smoke-buyer@example.test', false),
  ('00000000-0000-0000-0000-000000000000', '0d0e0000-0000-4000-8000-000000000002', 'authenticated', 'authenticated', null, true);

-- A SKU with at least 5 on hand and no buffer.
select set_config('t.variant', (
  select l.variant_id::text from public.stock_levels l
  join public.variants v on v.id = l.variant_id join public.products p on p.id = v.product_id
  where l.on_hand >= 5 and p.online_buffer = 0 and p.status = 'active' and v.option_key is null
  order by v.sku limit 1), true);
select set_config('t.on_hand_before', (select on_hand::text from public.stock_levels where variant_id = current_setting('t.variant')::uuid), true);

-- The buyer holds 3.
set local role authenticated;
set local request.jwt.claims = '{"sub":"0d0e0000-0000-4000-8000-000000000001","role":"authenticated","is_anonymous":false,"aal":"aal1"}';
select public.bag_set_line(current_setting('t.variant')::uuid, 3, 'set');
-- A shopper can't create orders or record payments.
do $$
begin
  perform public.order_record_payment(gen_random_uuid(), 'mock', 'x', 1, 'paid');
  perform set_config('t.shopper_pays', 'ALLOWED (bug)', true);
exception when others then
  perform set_config('t.shopper_pays', sqlstate, true);
end $$;
reset role;

-- The server creates the order.
set local role service_role;
select set_config('t.order', public.order_create(
  '0d0e0000-0000-4000-8000-000000000001', 'web', 'collect', 'card',
  '{"name":"Smoke Test","phone":"+27821234567","email":"smoke-buyer@example.test"}', null,
  (select jsonb_build_array(jsonb_build_object('variant_id', v.id, 'qty', 3, 'unit_price_cents', 1000, 'sku', v.sku,
     'product_slug', p.slug, 'option_key', null, 'name', p.name, 'option_label', null))
   from public.variants v join public.products p on p.id = v.product_id where v.id = current_setting('t.variant')::uuid),
  0, 30, false, current_setting('t.collect_store')::uuid)::text, true);
select set_config('t.order_id', (current_setting('t.order')::jsonb ->> 'id'), true);
select set_config('t.holds_after_create', (select json_build_object(
  'order_holds', (select coalesce(sum(qty), 0) from public.stock_holds where order_id = current_setting('t.order_id')::uuid),
  'bag_lines', (select count(*) from public.cart_lines cl join public.carts c on c.id = cl.cart_id where c.owner_id = '0d0e0000-0000-4000-8000-000000000001'))::text), true);

-- Wrong amount: not paid.
select set_config('t.mismatch', public.order_record_payment(current_setting('t.order_id')::uuid, 'mock', 'smoke-1', 1, 'paid')::text, true);
-- Right amount: paid, stock leaves.
select set_config('t.paid', public.order_record_payment(current_setting('t.order_id')::uuid, 'mock', 'smoke-2', 3000, 'paid')::text, true);
-- The same notification again changes nothing.
select set_config('t.replay', public.order_record_payment(current_setting('t.order_id')::uuid, 'mock', 'smoke-2', 3000, 'paid')::text, true);
-- A second, different payment for the paid order: kept, and flagged for a refund.
select set_config('t.second', public.order_record_payment(current_setting('t.order_id')::uuid, 'payfast', 'smoke-3', 3000, 'paid')::text, true);

-- The notification log: the server writes it, it can't be changed, and shoppers can't see it.
insert into public.payment_notifications (provider, verdict, reason, order_ref) values ('payfast', 'rejected', 'bad_signature', 'smoke');
do $$
begin
  update public.payment_notifications set reason = 'edited' where order_ref = 'smoke';
  perform set_config('t.log_edit', 'ALLOWED (bug)', true);
exception when others then
  perform set_config('t.log_edit', sqlstate, true);
end $$;
set local role authenticated;
set local request.jwt.claims = '{"sub":"0d0e0000-0000-4000-8000-000000000001","role":"authenticated","is_anonymous":false,"aal":"aal1"}';
select set_config('t.log_seen', (select count(*)::text from public.payment_notifications), true);
do $$
begin
  insert into public.payment_notifications (provider, verdict) values ('payfast', 'recorded');
  perform set_config('t.log_insert', 'ALLOWED (bug)', true);
exception when others then
  perform set_config('t.log_insert', sqlstate, true);
end $$;
set local role service_role;

-- Collection needs a store that offers it; delivery names none. (Checked before the bag, so an empty one is fine here.)
update public.locations set collects = false where code = 'SMOKE-COLLECT';
do $$
begin
  begin
    perform public.order_create('0d0e0000-0000-4000-8000-000000000001', 'web', 'collect', 'card', '{}', null, '[{"qty":1}]', 0);
    perform set_config('t.collect_no_store', 'ALLOWED (bug)', true);
  exception when others then perform set_config('t.collect_no_store', sqlstate || ' ' || sqlerrm, true); end;
  begin
    perform public.order_create('0d0e0000-0000-4000-8000-000000000001', 'web', 'collect', 'card', '{}', null, '[{"qty":1}]', 0, 30, false,
      current_setting('t.collect_store')::uuid);
    perform set_config('t.collect_store_off', 'ALLOWED (bug)', true);
  exception when others then perform set_config('t.collect_store_off', sqlstate || ' ' || sqlerrm, true); end;
  begin
    perform public.order_create('0d0e0000-0000-4000-8000-000000000001', 'web', 'courier', 'card', '{}', '{}', '[{"qty":1}]', 0, 30, false,
      current_setting('t.collect_store')::uuid);
    perform set_config('t.courier_with_store', 'ALLOWED (bug)', true);
  exception when others then perform set_config('t.courier_with_store', sqlstate || ' ' || sqlerrm, true); end;
end $$;

-- A guest can't order.
do $$
begin
  perform public.order_create('0d0e0000-0000-4000-8000-000000000002', 'web', 'collect', 'card', '{}', null, '[{"variant_id":"00000000-0000-0000-0000-000000000000","qty":1}]', 0);
  perform set_config('t.guest_order', 'ALLOWED (bug)', true);
exception when others then
  perform set_config('t.guest_order', sqlstate || ' ' || sqlerrm, true);
end $$;
reset role;

select json_build_object(
  'collect_without_store', current_setting('t.collect_no_store'),
  'collect_store_switched_off', current_setting('t.collect_store_off'),
  'courier_naming_a_store', current_setting('t.courier_with_store'),
  'order', current_setting('t.order')::jsonb - 'id',
  'after_create', current_setting('t.holds_after_create')::jsonb,
  'wrong_amount', current_setting('t.mismatch')::jsonb,
  'paid', current_setting('t.paid')::jsonb,
  'replay', current_setting('t.replay')::jsonb,
  'second_payment', current_setting('t.second')::jsonb,
  'log_edit', current_setting('t.log_edit'),
  'log_seen_by_shopper', current_setting('t.log_seen'),
  'log_insert_by_shopper', current_setting('t.log_insert'),
  'stock_moved', current_setting('t.on_hand_before')::int - (select on_hand from public.stock_levels where variant_id = current_setting('t.variant')::uuid),
  'holds_left', (select count(*) from public.stock_holds where order_id = current_setting('t.order_id')::uuid),
  'events', (select json_agg(kind order by id) from public.order_events where order_id = current_setting('t.order_id')::uuid),
  'shopper_records_payment', current_setting('t.shopper_pays'),
  'guest_orders', current_setting('t.guest_order')
) as result;

rollback;
