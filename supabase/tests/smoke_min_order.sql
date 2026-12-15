-- Smoke test for the minimum order, rolled back so it leaves nothing behind. Run:
--   npx supabase db query --remote --yes -f supabase/tests/smoke_min_order.sql
begin;

insert into public.locations (code, name, kind, collects, street, city, lat, lng, phone, ready_hours, hold_days)
values ('SMOKE-MIN', 'Smoke Min Store', 'store', true, '1 Test Road', 'Durban', -29.85, 31.02, '+27310000000', 4, 7);
select set_config('t.store', (select id::text from public.locations where code = 'SMOKE-MIN'), true);

insert into auth.users (instance_id, id, aud, role, email, is_anonymous)
values ('00000000-0000-0000-0000-000000000000', '0d0f0000-0000-4000-8000-000000000001', 'authenticated', 'authenticated', 'smoke-min@example.test', false);

select set_config('t.variant', (
  select l.variant_id::text from public.stock_levels l
  join public.variants v on v.id = l.variant_id join public.products p on p.id = v.product_id
  where l.on_hand >= 10 and p.online_buffer = 0 and p.status = 'active' and v.option_key is null
  order by v.sku limit 1), true);

-- Everyone, guests included, can read the minimum (the bag shows it).
set local role anon;
select set_config('t.anon_reads', (select min_order_cents::text from public.shop_settings), true);
-- A shopper can't change it.
set local role authenticated;
set local request.jwt.claims = '{"sub":"0d0f0000-0000-4000-8000-000000000001","role":"authenticated","is_anonymous":false,"aal":"aal1"}';
update public.shop_settings set min_order_cents = 0;
reset role;
select set_config('t.after_shopper_update', (select min_order_cents::text from public.shop_settings), true);

-- The buyer holds 3; an order of the same 3 at a price, made as the server does.
create function pg_temp.try_order(unit_cents int) returns text language plpgsql as $$
begin
  perform set_config('request.jwt.claims', '{"sub":"0d0f0000-0000-4000-8000-000000000001","role":"authenticated","is_anonymous":false,"aal":"aal1"}', true);
  set local role authenticated;
  perform public.bag_set_line(current_setting('t.variant')::uuid, 3, 'set');
  set local role service_role;
  perform public.order_create(
    '0d0f0000-0000-4000-8000-000000000001', 'web', 'collect', 'card',
    '{"name":"Smoke Test","phone":"+27821234567","email":"smoke-min@example.test"}', null,
    (select jsonb_build_array(jsonb_build_object('variant_id', v.id, 'qty', 3, 'unit_price_cents', unit_cents, 'sku', v.sku,
       'product_slug', p.slug, 'option_key', null, 'name', p.name, 'option_label', null))
     from public.variants v join public.products p on p.id = v.product_id where v.id = current_setting('t.variant')::uuid),
    9900, 30, false, current_setting('t.store')::uuid);
  reset role;
  return 'created';
exception when others then
  reset role;
  return sqlstate || ' ' || sqlerrm;
end $$;

select set_config('t.r300', pg_temp.try_order(10000), true);          -- R300 goods (+ R99 delivery): refused
select set_config('t.r500_01', pg_temp.try_order(16667), true);       -- R500.01 goods: allowed
select set_config('t.r499', pg_temp.try_order(16633), true);          -- R498.99 goods: refused
update public.shop_settings set min_order_cents = 0;
select set_config('t.no_minimum', pg_temp.try_order(100), true);      -- R3 with no minimum: allowed

select json_build_object(
  'anon_reads_minimum', current_setting('t.anon_reads') = '50000',
  'shopper_cannot_change_it', current_setting('t.after_shopper_update') = '50000',
  'r300_refused', current_setting('t.r300') like 'PT422%',
  'r300_message', current_setting('t.r300'),
  'r500_01_allowed', current_setting('t.r500_01') = 'created',
  'r498_99_refused', current_setting('t.r499') like 'PT422%',
  'zero_means_no_minimum', current_setting('t.no_minimum') = 'created'
) as result;

rollback;
