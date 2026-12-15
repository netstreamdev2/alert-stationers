-- Smoke test for a chosen alternative that isn't on the shelf either (order_alternative_missing), rolled back. Run:
--   npx supabase db query --remote --yes -f supabase/tests/smoke_alternative_missing.sql
-- Line 0: the swap's wallet difference is still there, so it's taken back.
-- Line 1: the customer spent it first, so it's kept and comes off their next choice.
begin;
-- These orders are small; the minimum order has its own test (smoke_min_order.sql).
update public.shop_settings set min_order_cents = 0;

-- A fictional collection store for this test (collection orders name one).
insert into public.locations (code, name, kind, collects, street, city, lat, lng, phone, ready_hours, hold_days)
values ('SMOKE-COLLECT', 'Smoke Collect Store', 'store', true, '1 Test Road', 'Durban', -29.85, 31.02, '+27310000000', 4, 7);
select set_config('t.collect_store', (select id::text from public.locations where code = 'SMOKE-COLLECT'), true);

insert into auth.users (instance_id, id, aud, role, email, is_anonymous)
values
  ('00000000-0000-0000-0000-000000000000', '0d100000-0000-4000-8000-000000000001', 'authenticated', 'authenticated', 'smoke-alt-buyer@example.test', false),
  ('00000000-0000-0000-0000-000000000000', '0d100000-0000-4000-8000-000000000002', 'authenticated', 'authenticated', 'smoke-alt-handler@example.test', false);
insert into public.staff (user_id, display_name, role) values ('0d100000-0000-4000-8000-000000000002', 'Smoke Handler', 'order_handler');

-- Two items the buyer orders (2 of each at R10.00), and a cheaper one staff offer instead.
create temp table pick_items on commit drop as
select l.variant_id, coalesce(v.price_cents, p.price_cents) as price, coalesce(v.price_cents, p.price_cents) < 1000 as cheap, v.sku
from public.stock_levels l
join public.variants v on v.id = l.variant_id join public.products p on p.id = v.product_id
where l.on_hand >= 10 and p.online_buffer = 0 and p.status = 'active' and v.active and v.option_key is null;
select set_config('t.alt', (select variant_id::text from pick_items where cheap order by sku limit 1), true);
select set_config('t.a', (select variant_id::text from pick_items where variant_id::text <> current_setting('t.alt') order by sku limit 1), true);
select set_config('t.b', (select variant_id::text from pick_items where variant_id::text <> current_setting('t.alt') order by sku offset 1 limit 1), true);
select set_config('t.alt_price', (select price::text from pick_items where variant_id::text = current_setting('t.alt')), true);

set local role authenticated;
set local request.jwt.claims = '{"sub":"0d100000-0000-4000-8000-000000000001","role":"authenticated","is_anonymous":false,"aal":"aal1"}';
select public.bag_set_line(current_setting('t.a')::uuid, 2, 'set');
select public.bag_set_line(current_setting('t.b')::uuid, 2, 'set');
reset role;
set local role service_role;
select set_config('t.lines', (select jsonb_agg(jsonb_build_object('variant_id', v.id, 'qty', 2, 'unit_price_cents', 1000, 'sku', v.sku,
     'product_slug', p.slug, 'option_key', null, 'name', p.name, 'option_label', null) order by v.sku)
   from public.variants v join public.products p on p.id = v.product_id
   where v.id in (current_setting('t.a')::uuid, current_setting('t.b')::uuid))::text, true);
select set_config('t.order', (public.order_create('0d100000-0000-4000-8000-000000000001', 'web', 'collect', 'card',
  '{"name":"Smoke","phone":"+27821234567","email":"smoke-alt-buyer@example.test"}', null, current_setting('t.lines')::jsonb, 0, 30, false, current_setting('t.collect_store')::uuid) ->> 'id'), true);
select public.order_record_payment(current_setting('t.order')::uuid, 'mock', 'smoke-alt-1', 4000, 'paid');
reset role;

create function pg_temp.attempt(p_sql text) returns text language plpgsql as $$
declare r text;
begin
  execute p_sql into r;
  return 'ok:' || coalesce(r, '');
exception when others then
  return sqlstate || ' ' || sqlerrm;
end $$;
create function pg_temp.on_hand(p_variant text) returns int language sql as $$
  select coalesce(sum(on_hand), 0)::int from public.stock_levels where variant_id = p_variant::uuid and location_id = private.online_location()
$$;
create function pg_temp.balance() returns int language sql as $$
  select coalesce(sum(cents), 0)::int from public.wallet_entries where user_id = '0d100000-0000-4000-8000-000000000001'
$$;
grant execute on all functions in schema pg_temp to authenticated;

-- Packing: both items missing; staff offer the cheaper one. The customer takes it for both.
set local role authenticated;
set local request.jwt.claims = '{"sub":"0d100000-0000-4000-8000-000000000002","role":"authenticated","aal":"aal2"}';
select public.order_report_shortfall(current_setting('t.order')::uuid, jsonb_build_array(
  jsonb_build_object('position', 0, 'missing', 2, 'alternative', current_setting('t.alt'), 'reason', 'missing'),
  jsonb_build_object('position', 1, 'missing', 2, 'alternative', current_setting('t.alt'), 'reason', 'missing')));
set local request.jwt.claims = '{"sub":"0d100000-0000-4000-8000-000000000001","role":"authenticated","is_anonymous":false,"aal":"aal1"}';
select public.order_choose_shortfall(id, 'alternative', current_setting('t.alt')::uuid)
from public.order_shortfalls where order_id = current_setting('t.order')::uuid order by position;
reset role;
select set_config('t.alt_stock_chosen', pg_temp.on_hand(current_setting('t.alt'))::text, true);
select set_config('t.balance_chosen', pg_temp.balance()::text, true);
-- One of line 0's alternative is already in the box.
insert into public.order_picks (order_id, position, alternative, qty) values (current_setting('t.order')::uuid, 0, true, 1);

set local role authenticated;
-- The customer can't report it; a handler can.
set local request.jwt.claims = '{"sub":"0d100000-0000-4000-8000-000000000001","role":"authenticated","is_anonymous":false,"aal":"aal1"}';
select set_config('t.shopper_reports', pg_temp.attempt(format('select public.order_alternative_missing(%L, 0, ''missing'')', current_setting('t.order'))), true);
set local request.jwt.claims = '{"sub":"0d100000-0000-4000-8000-000000000002","role":"authenticated","aal":"aal2"}';
select set_config('t.bad_reason', pg_temp.attempt(format('select public.order_alternative_missing(%L, 0, ''lost'')', current_setting('t.order'))), true);
select set_config('t.line0', pg_temp.attempt(format('select public.order_alternative_missing(%L, 0, ''missing'')', current_setting('t.order'))), true);
select set_config('t.line0_again', pg_temp.attempt(format('select public.order_alternative_missing(%L, 0, ''missing'')', current_setting('t.order'))), true);
reset role;
select set_config('t.alt_stock_line0', pg_temp.on_hand(current_setting('t.alt'))::text, true);
select set_config('t.balance_line0', pg_temp.balance()::text, true);

-- The customer takes what's left in the wallet out, then line 1's alternative turns out missing too.
insert into public.wallet_entries (user_id, order_id, kind, cents, note)
select '0d100000-0000-4000-8000-000000000001', current_setting('t.order')::uuid, 'withdrawal', -pg_temp.balance(), 'Smoke withdrawal';
set local role authenticated;
set local request.jwt.claims = '{"sub":"0d100000-0000-4000-8000-000000000002","role":"authenticated","aal":"aal2"}';
select set_config('t.line1', pg_temp.attempt(format('select public.order_alternative_missing(%L, 1, ''out_of_stock'')', current_setting('t.order'))), true);
reset role;
select set_config('t.alt_stock_line1', pg_temp.on_hand(current_setting('t.alt'))::text, true);

-- Choosing again: waiting isn't open while credit is kept, and the refund is less what they kept.
set local role authenticated;
set local request.jwt.claims = '{"sub":"0d100000-0000-4000-8000-000000000001","role":"authenticated","is_anonymous":false,"aal":"aal1"}';
select set_config('t.line1_wait', pg_temp.attempt(format('select public.order_choose_shortfall(%s, ''wait'')',
  (select id from public.order_shortfalls where order_id = current_setting('t.order')::uuid and position = 1))), true);
select set_config('t.line1_refund', pg_temp.attempt(format('select public.order_choose_shortfall(%s, ''refund'')',
  (select id from public.order_shortfalls where order_id = current_setting('t.order')::uuid and position = 1))), true);
select set_config('t.line0_wait', pg_temp.attempt(format('select public.order_choose_shortfall(%s, ''wait'')',
  (select id from public.order_shortfalls where order_id = current_setting('t.order')::uuid and position = 0))), true);
reset role;

select json_build_object(
  'alt_price', current_setting('t.alt_price')::int,
  'credit_each_line', 2 * (1000 - current_setting('t.alt_price')::int),
  'balance_after_choosing', current_setting('t.balance_chosen')::int,
  'alt_stock_after_choosing', current_setting('t.alt_stock_chosen')::int,
  'shopper_reports', current_setting('t.shopper_reports'),
  'bad_reason', current_setting('t.bad_reason'),
  'line0', current_setting('t.line0'),
  'line0_again', current_setting('t.line0_again'),
  'alt_stock_after_line0 (chosen + 1 back)', current_setting('t.alt_stock_line0')::int,
  'balance_after_line0 (one credit taken back)', current_setting('t.balance_line0')::int,
  'line1', current_setting('t.line1'),
  'alt_stock_after_line1 (out of stock: 0)', current_setting('t.alt_stock_line1')::int,
  'line1_wait', current_setting('t.line1_wait'),
  'line1_refund (2000 - kept)', current_setting('t.line1_refund'),
  'line0_wait', current_setting('t.line0_wait'),
  'shortfalls', (select json_agg(json_build_object('position', position, 'choice', choice, 'credit_kept', credit_kept,
      'failed_has_alt', current_setting('t.alt')::uuid = any (failed_alternatives), 'failed_name', failed_name, 'refund_cents', refund_cents,
      'options_include_alt', exists (select 1 from public.order_shortfall_options o where o.shortfall_id = s.id and o.variant_id = current_setting('t.alt')::uuid),
      'options', (select count(*) from public.order_shortfall_options o where o.shortfall_id = s.id)) order by position)
    from public.order_shortfalls s where order_id = current_setting('t.order')::uuid),
  'alt_picks_left', (select count(*) from public.order_picks where order_id = current_setting('t.order')::uuid and alternative),
  'wallet', (select json_agg(json_build_object('kind', kind, 'cents', cents) order by id) from public.wallet_entries
             where user_id = '0d100000-0000-4000-8000-000000000001'),
  'notices', (select json_agg(title order by id) from public.notifications where user_id = '0d100000-0000-4000-8000-000000000001' and kind = 'shortfall'),
  'events', (select json_agg(note order by id) from public.order_events where order_id = current_setting('t.order')::uuid and kind in ('shortfall', 'refund_due'))
) as result;

rollback;
