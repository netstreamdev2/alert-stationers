-- Smoke test for staff order actions (order_advance, order_cancel_unpaid), rolled back. Run:
--   npx supabase db query --remote --yes -f supabase/tests/smoke_staff_orders.sql
begin;
-- These orders are small; the minimum order has its own test (smoke_min_order.sql).
update public.shop_settings set min_order_cents = 0;

-- A fictional collection store for this test (collection orders name one).
insert into public.locations (code, name, kind, collects, street, city, lat, lng, phone, ready_hours, hold_days)
values ('SMOKE-COLLECT', 'Smoke Collect Store', 'store', true, '1 Test Road', 'Durban', -29.85, 31.02, '+27310000000', 4, 7);
select set_config('t.collect_store', (select id::text from public.locations where code = 'SMOKE-COLLECT'), true);

insert into auth.users (instance_id, id, aud, role, email, is_anonymous)
values
  ('00000000-0000-0000-0000-000000000000', '0d0f0000-0000-4000-8000-000000000001', 'authenticated', 'authenticated', 'smoke-buyer2@example.test', false),
  ('00000000-0000-0000-0000-000000000000', '0d0f0000-0000-4000-8000-000000000002', 'authenticated', 'authenticated', 'smoke-handler@example.test', false),
  ('00000000-0000-0000-0000-000000000000', '0d0f0000-0000-4000-8000-000000000003', 'authenticated', 'authenticated', 'smoke-stock@example.test', false);
insert into public.staff (user_id, display_name, role) values
  ('0d0f0000-0000-4000-8000-000000000002', 'Smoke Handler', 'order_handler'),
  ('0d0f0000-0000-4000-8000-000000000003', 'Smoke Stock', 'stock_manager');

select set_config('t.variant', (
  select l.variant_id::text from public.stock_levels l
  join public.variants v on v.id = l.variant_id join public.products p on p.id = v.product_id
  where l.on_hand >= 5 and p.online_buffer = 0 and p.status = 'active' and v.option_key is null
  order by v.sku limit 1), true);

-- Two orders for the buyer: one paid (collect), one left unpaid (courier). Each needs a held bag.
set local role authenticated;
set local request.jwt.claims = '{"sub":"0d0f0000-0000-4000-8000-000000000001","role":"authenticated","is_anonymous":false,"aal":"aal1"}';
select public.bag_set_line(current_setting('t.variant')::uuid, 1, 'set');
reset role;
set local role service_role;
select set_config('t.lines', (select jsonb_build_array(jsonb_build_object('variant_id', v.id, 'qty', 1, 'unit_price_cents', 1000, 'sku', v.sku,
     'product_slug', p.slug, 'option_key', null, 'name', p.name, 'option_label', null))
   from public.variants v join public.products p on p.id = v.product_id where v.id = current_setting('t.variant')::uuid)::text, true);
select set_config('t.paid_order', (public.order_create('0d0f0000-0000-4000-8000-000000000001', 'web', 'collect', 'card',
  '{"name":"Smoke","phone":"+27821234567","email":"smoke-buyer2@example.test"}', null, current_setting('t.lines')::jsonb, 0, 30, false, current_setting('t.collect_store')::uuid) ->> 'id'), true);
select public.order_record_payment(current_setting('t.paid_order')::uuid, 'mock', 'smoke-staff-1', 1000, 'paid');
reset role;
set local role authenticated;
select public.bag_set_line(current_setting('t.variant')::uuid, 1, 'set');
reset role;
set local role service_role;
select set_config('t.unpaid_order', (public.order_create('0d0f0000-0000-4000-8000-000000000001', 'app', 'courier', 'card',
  '{"name":"Smoke","phone":"+27821234567","email":"smoke-buyer2@example.test"}',
  '{"street":"1 Test St","suburb":"Test","city":"Test","province":"Gauteng","postalCode":"0001"}', current_setting('t.lines')::jsonb, 0) ->> 'id'), true);
reset role;

-- Try an RPC as someone, recording the SQLSTATE (or the result).
create function pg_temp.attempt(p_sql text) returns text language plpgsql as $$
declare r text;
begin
  execute p_sql into r;
  return 'ok:' || coalesce(r, '');
exception when others then
  return sqlstate;
end $$;

set local role authenticated;

-- The shopper can't move their own order on.
set local request.jwt.claims = '{"sub":"0d0f0000-0000-4000-8000-000000000001","role":"authenticated","aal":"aal1"}';
select set_config('t.shopper', pg_temp.attempt(format('select public.order_advance(%L, ''paid'')', current_setting('t.paid_order'))), true);

-- A stock manager isn't an order handler.
set local request.jwt.claims = '{"sub":"0d0f0000-0000-4000-8000-000000000003","role":"authenticated","aal":"aal2"}';
select set_config('t.stock_manager', pg_temp.attempt(format('select public.order_advance(%L, ''paid'')', current_setting('t.paid_order'))), true);

-- An order handler without MFA in this session is refused.
set local request.jwt.claims = '{"sub":"0d0f0000-0000-4000-8000-000000000002","role":"authenticated","aal":"aal1"}';
select set_config('t.no_mfa', pg_temp.attempt(format('select public.order_advance(%L, ''paid'')', current_setting('t.paid_order'))), true);

-- With MFA: paid → packed; pressing again from the same stale page is a conflict.
set local request.jwt.claims = '{"sub":"0d0f0000-0000-4000-8000-000000000002","role":"authenticated","aal":"aal2"}';
-- Packing needs every item counted into the box first.
select set_config('t.unpicked', pg_temp.attempt(format('select public.order_advance(%L, ''paid'')', current_setting('t.paid_order'))), true);
select public.order_pick_set(current_setting('t.paid_order')::uuid, 0, false, 1);
select set_config('t.step1', pg_temp.attempt(format('select public.order_advance(%L, ''paid'', ''Packed by smoke test'')', current_setting('t.paid_order'))), true);
select set_config('t.stale', pg_temp.attempt(format('select public.order_advance(%L, ''paid'')', current_setting('t.paid_order'))), true);
select set_config('t.step2', pg_temp.attempt(format('select public.order_advance(%L, ''packed'')', current_setting('t.paid_order'))), true);
select set_config('t.step3', pg_temp.attempt(format('select public.order_advance(%L, ''ready'')', current_setting('t.paid_order'))), true);
select set_config('t.past_end', pg_temp.attempt(format('select public.order_advance(%L, ''collected'')', current_setting('t.paid_order'))), true);
-- A paid order can't be cancelled here; an unpaid one can't be packed.
select set_config('t.cancel_paid', pg_temp.attempt(format('select public.order_cancel_unpaid(%L, ''Test reason'')', current_setting('t.paid_order'))), true);
select set_config('t.advance_unpaid', pg_temp.attempt(format('select public.order_advance(%L, ''awaiting_payment'')', current_setting('t.unpaid_order'))), true);
select set_config('t.no_reason', pg_temp.attempt(format('select public.order_cancel_unpaid(%L, '' '')', current_setting('t.unpaid_order'))), true);
select set_config('t.holds_before', (select coalesce(sum(qty), 0)::text from public.stock_holds where order_id = current_setting('t.unpaid_order')::uuid), true);
select set_config('t.cancel', pg_temp.attempt(format('select public.order_cancel_unpaid(%L, ''Customer asked by phone'')', current_setting('t.unpaid_order'))), true);

-- The shopper sees the staff steps in their own history.
set local request.jwt.claims = '{"sub":"0d0f0000-0000-4000-8000-000000000001","role":"authenticated","aal":"aal1"}';
select set_config('t.shopper_sees', (select json_agg(status order by id)::text from public.order_events
  where order_id = current_setting('t.paid_order')::uuid and kind = 'status'), true);
reset role;

select json_build_object(
  'shopper_advances', current_setting('t.shopper'),
  'stock_manager_advances', current_setting('t.stock_manager'),
  'handler_without_mfa', current_setting('t.no_mfa'),
  'pack_before_picking', current_setting('t.unpicked'),
  'step1', current_setting('t.step1'),
  'stale_press', current_setting('t.stale'),
  'step2', current_setting('t.step2'),
  'step3', current_setting('t.step3'),
  'past_the_end', current_setting('t.past_end'),
  'cancel_paid', current_setting('t.cancel_paid'),
  'advance_unpaid', current_setting('t.advance_unpaid'),
  'cancel_without_reason', current_setting('t.no_reason'),
  'unpaid_holds_before', current_setting('t.holds_before')::int,
  'cancel', current_setting('t.cancel'),
  'unpaid_holds_after', (select count(*) from public.stock_holds where order_id = current_setting('t.unpaid_order')::uuid),
  'shopper_sees_steps', current_setting('t.shopper_sees')::json,
  'events', (select json_agg(json_build_object('kind', kind, 'status', status, 'note', note, 'actor_set', actor is not null) order by id)
             from public.order_events where order_id in (current_setting('t.paid_order')::uuid, current_setting('t.unpaid_order')::uuid)),
  'audited', (select json_agg(action order by id) from public.audit_log where actor = '0d0f0000-0000-4000-8000-000000000002' and table_name = 'orders')
) as result;

rollback;
