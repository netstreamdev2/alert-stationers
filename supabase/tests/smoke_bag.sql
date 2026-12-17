-- Smoke test for the bag, RLS and availability, run as two shoppers inside one transaction that
-- is rolled back, so it leaves nothing behind. Run:
--   npx supabase db query --remote --yes -f supabase/tests/smoke_bag.sql
-- The concurrency test (many sessions racing for the last units) lives in packages/db.
begin;

insert into auth.users (instance_id, id, aud, role, email, is_anonymous)
values
  ('00000000-0000-0000-0000-000000000000', '5a0e0000-0000-4000-8000-000000000001', 'authenticated', 'authenticated', 'smoke-a@example.test', true),
  ('00000000-0000-0000-0000-000000000000', '5a0e0000-0000-4000-8000-000000000002', 'authenticated', 'authenticated', 'smoke-b@example.test', false);

-- A SKU with a little stock and no buffer.
select set_config('t.variant', (
  select l.variant_id::text from public.stock_levels l
  join public.variants v on v.id = l.variant_id join public.products p on p.id = v.product_id
  where l.on_hand between 3 and 8 and p.online_buffer = 0 and p.status = 'active' and v.active order by v.sku limit 1), true);
select set_config('t.on_hand', (
  select on_hand::text from public.stock_levels where variant_id = current_setting('t.variant')::uuid), true);

set local role authenticated;

-- Shopper A (guest) asks for everything.
set local request.jwt.claims = '{"sub":"5a0e0000-0000-4000-8000-000000000001","role":"authenticated","is_anonymous":true,"aal":"aal1"}';
select set_config('t.a1', public.bag_set_line(current_setting('t.variant')::uuid, 999, 'set')::text, true);
-- RLS: a shopper sees products but no costs, stock levels, holds or drafts.
select set_config('t.rls', json_build_object(
  'products', (select count(*) from public.products),
  'variant_admin', (select count(*) from public.variant_admin),
  'stock_levels', (select count(*) from public.stock_levels),
  'stock_holds', (select count(*) from public.stock_holds),
  'audit_log', (select count(*) from public.audit_log),
  'own_carts', (select count(*) from public.carts)
)::text, true);

-- Shopper B (account) wants one: must be refused, A holds it all.
set local request.jwt.claims = '{"sub":"5a0e0000-0000-4000-8000-000000000002","role":"authenticated","is_anonymous":false,"aal":"aal1"}';
select set_config('t.b1', public.bag_set_line(current_setting('t.variant')::uuid, 1, 'add')::text, true);
select set_config('t.b_sees_a_cart', (select count(*)::text from public.carts), true);
select set_config('t.avail1', (select available::text from public.get_availability(array[current_setting('t.variant')::uuid])), true);

-- A drops to 1; B can now have some.
set local request.jwt.claims = '{"sub":"5a0e0000-0000-4000-8000-000000000001","role":"authenticated","is_anonymous":true,"aal":"aal1"}';
select set_config('t.a2', public.bag_set_line(current_setting('t.variant')::uuid, 1, 'set')::text, true);
set local request.jwt.claims = '{"sub":"5a0e0000-0000-4000-8000-000000000002","role":"authenticated","is_anonymous":false,"aal":"aal1"}';
select set_config('t.b2', public.bag_set_line(current_setting('t.variant')::uuid, 999, 'set')::text, true);

-- A non-editor can't publish content.
do $$
begin
  perform public.cms_save_draft('page:home', '{}'::jsonb, 1, 0);
  perform set_config('t.cms', 'ALLOWED (bug)', true);
exception when others then
  perform set_config('t.cms', sqlstate || ' ' || sqlerrm, true);
end $$;

reset role;
-- Expire A's hold: it must stop counting immediately, without waiting for the sweep.
update public.stock_holds set expires_at = now() - interval '1 second'
where cart_id = (select id from public.carts where owner_id = '5a0e0000-0000-4000-8000-000000000001');
set local role authenticated;
select set_config('t.avail_after_expiry', (select available::text from public.get_availability(array[current_setting('t.variant')::uuid])), true);
set local request.jwt.claims = '{"sub":"5a0e0000-0000-4000-8000-000000000001","role":"authenticated","is_anonymous":true,"aal":"aal1"}';
select set_config('t.a_get', public.bag_get()::text, true);
reset role;

select json_build_object(
  'on_hand', current_setting('t.on_hand')::int,
  'a_takes_all', current_setting('t.a1')::jsonb -> 'notices',
  'rls_as_shopper', current_setting('t.rls')::jsonb,
  'b_refused', current_setting('t.b1')::jsonb -> 'notices',
  'b_sees_carts', current_setting('t.b_sees_a_cart')::int,
  'available_while_a_holds', current_setting('t.avail1')::int,
  'a_reduces', current_setting('t.a2')::jsonb -> 'lines' -> 0 -> 'qty',
  'b_gets_rest', current_setting('t.b2')::jsonb -> 'notices',
  'shopper_saves_cms_draft', current_setting('t.cms'),
  'available_after_a_expired', current_setting('t.avail_after_expiry')::int,
  'a_line_held_after_expiry', current_setting('t.a_get')::jsonb -> 'lines' -> 0 -> 'held'
) as result;

rollback;
