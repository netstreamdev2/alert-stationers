-- Accounts and orders.
--
-- Guests (anonymous sessions) can fill a bag; everything personal needs a real account. When a
-- guest signs in to an existing account, a one-time hand-off token carries their bag across.
--
-- Orders are created only by the server (order_create, service_role only), from the shopper's
-- held bag, at prices the server worked out. Creating an order turns the bag's holds into order
-- holds for the payment window. Only a verified payment notification marks it paid
-- (order_record_payment, service_role only, exactly once per provider transaction), and only then
-- does stock leave through sale movements.

-- ─── Profiles ────────────────────────────────────────────────────────────────────────────────
create table public.profiles (
  user_id uuid primary key references auth.users (id) on delete cascade,
  full_name text check (char_length(full_name) between 2 and 60),
  phone text check (phone ~ '^\+27[1-8][0-9]{8}$'),
  marketing_consent boolean not null default false,
  marketing_consent_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create trigger profiles_touch before update on public.profiles for each row execute function private.touch_updated_at();

create function private.is_account() returns boolean
language sql stable set search_path = '' as $$
  select (select auth.uid()) is not null
     and not coalesce(((select auth.jwt()) ->> 'is_anonymous')::boolean, false)
$$;
grant execute on function private.is_account() to authenticated;

alter table public.profiles enable row level security;
grant select, insert, update on public.profiles to authenticated;
create policy profiles_own_read on public.profiles for select to authenticated
  using ((user_id = (select auth.uid()) and private.is_account()) or private.staff_can('{order_handler}'));
create policy profiles_own_insert on public.profiles for insert to authenticated
  with check (user_id = (select auth.uid()) and private.is_account());
create policy profiles_own_update on public.profiles for update to authenticated
  using (user_id = (select auth.uid()) and private.is_account())
  with check (user_id = (select auth.uid()) and private.is_account());

-- ─── Bag hand-off (guest → existing account) ─────────────────────────────────────────────────
create table private.bag_handoffs (
  token_hash bytea primary key,
  cart_id uuid not null references public.carts (id) on delete cascade,
  expires_at timestamptz not null
);

-- As the guest: a one-time secret for this bag, valid for 15 minutes. Only the device holding
-- the guest session can get it, and only that device can hand it to the account.
create function public.bag_handoff_create() returns text
language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := private.require_user();
  cart uuid;
  token text;
begin
  if not coalesce(((select auth.jwt()) ->> 'is_anonymous')::boolean, false) then
    return null;
  end if;
  select id into cart from public.carts where owner_id = uid and status = 'active';
  if cart is null or not exists (select 1 from public.cart_lines where cart_id = cart) then
    return null;
  end if;
  token := replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', '');
  delete from private.bag_handoffs where cart_id = cart or expires_at < now();
  insert into private.bag_handoffs (token_hash, cart_id, expires_at)
  values (sha256(convert_to(token, 'UTF8')), cart, now() + interval '15 minutes');
  return token;
end $$;

-- As the account: merge the guest bag in (quantities add up, then the usual limits and stock
-- checks apply), and close the guest bag. Returns the merged bag.
create function public.bag_handoff_claim(p_token text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := private.require_user();
  guest_cart uuid;
  own_cart uuid;
  line record;
  result jsonb;
  notices jsonb := '[]'::jsonb;
begin
  if not private.is_account() then
    raise exception 'Sign in first' using errcode = 'PT401';
  end if;
  if p_token is null or char_length(p_token) <> 64 then
    raise exception 'Invalid hand-off' using errcode = 'PT422';
  end if;
  delete from private.bag_handoffs
  where token_hash = sha256(convert_to(p_token, 'UTF8')) and expires_at > now()
  returning cart_id into guest_cart;
  if guest_cart is null then
    return private.bag_snapshot(private.lock_active_cart(uid, true)) || jsonb_build_object('notices', '[]'::jsonb);
  end if;

  own_cart := private.lock_active_cart(uid, true);
  perform 1 from public.carts where id = guest_cart for update;

  for line in
    select g.variant_id, g.qty + coalesce(o.qty, 0) as total
    from public.cart_lines g
    left join public.cart_lines o on o.cart_id = own_cart and o.variant_id = g.variant_id
    where g.cart_id = guest_cart
    order by g.variant_id
  loop
    -- Release the guest's hold first, so its units count for the account's bag.
    delete from public.stock_holds where cart_id = guest_cart and variant_id = line.variant_id and kind = 'bag';
    result := private.bag_apply(own_cart, line.variant_id, line.total);
    notices := notices || coalesce(result -> 'notices', '[]'::jsonb);
  end loop;

  delete from public.stock_holds where cart_id = guest_cart;
  delete from public.cart_lines where cart_id = guest_cart;
  update public.carts set status = 'abandoned', holds_expire_at = null, updated_at = now() where id = guest_cart;

  return private.bag_snapshot(own_cart)
    || jsonb_build_object('notices', (select coalesce(jsonb_agg(n), '[]'::jsonb) from jsonb_array_elements(notices) n where n ->> 'reason' <> 'ok'));
end $$;

revoke execute on function public.bag_handoff_create() from public;
revoke execute on function public.bag_handoff_claim(text) from public;
grant execute on function public.bag_handoff_create() to authenticated;
grant execute on function public.bag_handoff_claim(text) to authenticated;

-- ─── Orders ──────────────────────────────────────────────────────────────────────────────────
create type public.order_status as enum
  ('awaiting_payment', 'paid', 'packing', 'ready', 'out_for_delivery', 'completed', 'cancelled', 'expired');

create sequence public.order_number_seq start 100001;

create table public.orders (
  id uuid primary key default gen_random_uuid(),
  number text not null unique default ('AS-' || nextval('public.order_number_seq')),
  user_id uuid not null references auth.users (id) on delete restrict,
  channel text not null check (channel in ('web', 'app')),
  status public.order_status not null default 'awaiting_payment',
  fulfilment text not null check (fulfilment in ('courier', 'collect')),
  payment_method text not null check (payment_method in ('card', 'eft')),
  contact jsonb not null check (jsonb_typeof(contact) = 'object'),
  address jsonb check (address is null or jsonb_typeof(address) = 'object'),
  subtotal_cents int not null check (subtotal_cents >= 0),
  delivery_cents int not null check (delivery_cents >= 0),
  total_cents int not null check (total_cents > 0),
  payment_expires_at timestamptz not null,
  paid_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (total_cents = subtotal_cents + delivery_cents),
  check (fulfilment = 'collect' or address is not null)
);
create index orders_user on public.orders (user_id, created_at desc);
create index orders_status on public.orders (status, created_at desc);
create trigger orders_touch before update on public.orders for each row execute function private.touch_updated_at();

create table public.order_lines (
  order_id uuid not null references public.orders (id) on delete cascade,
  position int not null check (position >= 0),
  variant_id uuid not null references public.variants (id) on delete restrict,
  sku text not null,
  product_slug text not null,
  option_key text,
  name text not null,
  option_label text,
  qty int not null check (qty between 1 and 999),
  unit_price_cents int not null check (unit_price_cents >= 0),
  line_total_cents int not null,
  -- Units paid for that weren't there (found when the payment landed). Staff resolve these.
  short_qty int not null default 0 check (short_qty between 0 and qty),
  primary key (order_id, position),
  check (line_total_cents = qty * unit_price_cents)
);
create index order_lines_variant on public.order_lines (variant_id);

-- What happened to an order, in order. Append-only.
create table public.order_events (
  id bigint generated always as identity primary key,
  order_id uuid not null references public.orders (id) on delete cascade,
  at timestamptz not null default now(),
  kind text not null check (kind in ('created', 'payment_failed', 'paid', 'shortfall', 'amount_mismatch', 'status', 'expired', 'cancelled')),
  status public.order_status,
  note text check (char_length(note) <= 500),
  actor uuid
);
create index order_events_order on public.order_events (order_id, at);
create trigger order_events_append_only before update or delete on public.order_events
  for each row execute function private.forbid_change();

-- Every provider notification we accepted, once each.
create table public.payments (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references public.orders (id) on delete restrict,
  provider text not null check (provider in ('payfast', 'yoco', 'payflex', 'mock')),
  provider_ref text not null check (char_length(provider_ref) between 1 and 120),
  amount_cents int not null,
  outcome text not null check (outcome in ('paid', 'failed')),
  received_at timestamptz not null default now(),
  unique (provider, provider_ref)
);
create index payments_order on public.payments (order_id);
create trigger payments_append_only before update or delete on public.payments
  for each row execute function private.forbid_change();

alter table public.stock_holds add column order_id uuid references public.orders (id) on delete cascade;
alter table public.stock_holds add constraint stock_holds_order_link check ((kind = 'order') = (order_id is not null));
create index stock_holds_by_order on public.stock_holds (order_id) where order_id is not null;

-- ─── Creating an order (server only) ─────────────────────────────────────────────────────────
-- p_lines: [{variant_id, qty, unit_price_cents, sku, product_slug, option_key, name, option_label}]
-- exactly the shopper's bag, priced by the server. Refuses (PT409) unless every line is still
-- held for this shopper, in exactly that quantity.
create function public.order_create(
  p_user uuid, p_channel text, p_fulfilment text, p_payment text, p_contact jsonb, p_address jsonb,
  p_lines jsonb, p_delivery_cents int, p_payment_minutes int default 30
) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  cart uuid;
  subtotal int;
  new_order public.orders;
  bad int;
begin
  if not exists (select 1 from auth.users u where u.id = p_user and not u.is_anonymous) then
    raise exception 'Orders need a signed-in account' using errcode = 'PT403';
  end if;
  if jsonb_typeof(p_lines) <> 'array' or jsonb_array_length(p_lines) = 0 then
    raise exception 'Nothing to order' using errcode = 'PT422';
  end if;
  if p_payment_minutes not between 5 and 60 then
    raise exception 'Invalid payment window' using errcode = 'PT422';
  end if;

  select id into cart from public.carts where owner_id = p_user and status = 'active' for update;
  if cart is null then
    raise exception 'Your bag is empty' using errcode = 'PT409';
  end if;

  -- Lock the SKUs in the bag, in variant order (the bag functions' lock order).
  perform 1 from public.stock_levels sl
  where sl.variant_id in (select variant_id from public.cart_lines where cart_id = cart)
  order by sl.variant_id
  for update;

  -- The priced lines must be exactly the bag, every line still fully held.
  select count(*) into bad
  from (
    select (l ->> 'variant_id')::uuid as variant_id, (l ->> 'qty')::int as qty
    from jsonb_array_elements(p_lines) l
  ) want
  full join public.cart_lines cl on cl.cart_id = cart and cl.variant_id = want.variant_id
  left join public.stock_holds h on h.cart_id = cart and h.kind = 'bag' and h.variant_id = cl.variant_id
  where want.variant_id is null or cl.variant_id is null or want.qty <> cl.qty
     or h.id is null or h.qty < cl.qty or h.expires_at <= clock_timestamp();
  if bad > 0 then
    raise exception 'Your bag changed. Check it, then try again.' using errcode = 'PT409';
  end if;

  select sum((l ->> 'qty')::int * (l ->> 'unit_price_cents')::int) into subtotal from jsonb_array_elements(p_lines) l;

  insert into public.orders (user_id, channel, fulfilment, payment_method, contact, address,
                             subtotal_cents, delivery_cents, total_cents, payment_expires_at)
  values (p_user, p_channel, p_fulfilment, p_payment, p_contact, p_address,
          subtotal, p_delivery_cents, subtotal + p_delivery_cents,
          clock_timestamp() + make_interval(mins => p_payment_minutes))
  returning * into new_order;

  insert into public.order_lines (order_id, position, variant_id, sku, product_slug, option_key, name, option_label,
                                  qty, unit_price_cents, line_total_cents)
  select new_order.id, (ord - 1)::int, (l ->> 'variant_id')::uuid, l ->> 'sku', l ->> 'product_slug', l ->> 'option_key',
         l ->> 'name', l ->> 'option_label', (l ->> 'qty')::int, (l ->> 'unit_price_cents')::int,
         (l ->> 'qty')::int * (l ->> 'unit_price_cents')::int
  from jsonb_array_elements(p_lines) with ordinality as x(l, ord);

  -- The bag's holds become this order's holds for the payment window.
  update public.stock_holds
  set kind = 'order', cart_id = null, order_id = new_order.id, expires_at = new_order.payment_expires_at
  where cart_id = cart and kind = 'bag';
  delete from public.cart_lines where cart_id = cart;
  update public.carts set holds_expire_at = null, updated_at = now() where id = cart;

  insert into public.order_events (order_id, kind, status, actor) values (new_order.id, 'created', 'awaiting_payment', p_user);
  return jsonb_build_object('id', new_order.id, 'number', new_order.number, 'totalCents', new_order.total_cents,
                            'paymentExpiresAt', new_order.payment_expires_at);
end $$;

-- ─── Recording a payment notification (server only, after verifying it) ──────────────────────
create function public.order_record_payment(
  p_order uuid, p_provider text, p_provider_ref text, p_amount_cents int, p_outcome text
) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  o public.orders;
  line record;
  covered int;
  free int;
  any_short boolean := false;
begin
  select * into o from public.orders where id = p_order for update;
  if not found then
    raise exception 'No such order' using errcode = 'PT404';
  end if;

  -- Exactly once per provider transaction: a replayed notification changes nothing.
  insert into public.payments (order_id, provider, provider_ref, amount_cents, outcome)
  values (p_order, p_provider, p_provider_ref, p_amount_cents, p_outcome)
  on conflict (provider, provider_ref) do nothing;
  if not found then
    return jsonb_build_object('status', o.status, 'replayed', true);
  end if;

  if p_outcome = 'failed' then
    insert into public.order_events (order_id, kind, status, note) values (p_order, 'payment_failed', o.status, p_provider);
    return jsonb_build_object('status', o.status);
  end if;

  if p_amount_cents <> o.total_cents then
    insert into public.order_events (order_id, kind, status, note)
    values (p_order, 'amount_mismatch', o.status, format('Paid %s, expected %s', p_amount_cents, o.total_cents));
    return jsonb_build_object('status', o.status, 'mismatch', true);
  end if;
  if o.status not in ('awaiting_payment', 'expired') then
    return jsonb_build_object('status', o.status);
  end if;

  perform 1 from public.stock_levels sl
  where sl.variant_id in (select variant_id from public.order_lines where order_id = p_order)
  order by sl.variant_id
  for update;

  for line in
    select ol.position, ol.variant_id, ol.qty, ol.product_slug,
           (select h.qty from public.stock_holds h where h.order_id = p_order and h.variant_id = ol.variant_id
              and h.expires_at > clock_timestamp()) as held,
           (select l.location_id from public.stock_holds l where l.order_id = p_order and l.variant_id = ol.variant_id limit 1) as hold_location
    from public.order_lines ol where ol.order_id = p_order order by ol.variant_id
  loop
    covered := least(coalesce(line.held, 0), line.qty);
    if covered < line.qty then
      -- The payment window lapsed; take what's still free, if anything.
      select greatest(sl.on_hand - coalesce((
               select sum(h.qty) from public.stock_holds h
               where h.variant_id = line.variant_id and h.location_id = sl.location_id
                 and h.expires_at > clock_timestamp() and h.order_id is distinct from p_order), 0)
             - p.online_buffer, 0)
      into free
      from public.stock_levels sl
      join public.variants v on v.id = sl.variant_id
      join public.products p on p.id = v.product_id
      where sl.variant_id = line.variant_id and sl.location_id = coalesce(line.hold_location, private.online_location());
      covered := covered + least(coalesce(free, 0), line.qty - covered);
    end if;
    if covered < line.qty then
      any_short := true;
      update public.order_lines set short_qty = line.qty - covered where order_id = p_order and position = line.position;
    end if;
    if covered > 0 then
      insert into public.stock_movements (variant_id, location_id, kind, qty, reference, actor)
      values (line.variant_id, coalesce(line.hold_location, private.online_location()), 'sale', -covered, o.number, null);
    end if;
  end loop;

  delete from public.stock_holds where order_id = p_order;
  update public.orders set status = 'paid', paid_at = now() where id = p_order;
  insert into public.order_events (order_id, kind, status, note) values (p_order, 'paid', 'paid', p_provider);
  if any_short then
    insert into public.order_events (order_id, kind, status, note)
    values (p_order, 'shortfall', 'paid', 'Some items sold out before payment arrived.');
  end if;
  return jsonb_build_object('status', 'paid', 'shortfall', any_short);
end $$;

revoke execute on function public.order_create(uuid, text, text, text, jsonb, jsonb, jsonb, int, int) from public, anon, authenticated;
revoke execute on function public.order_record_payment(uuid, text, text, int, text) from public, anon, authenticated;
grant execute on function public.order_create(uuid, text, text, text, jsonb, jsonb, jsonb, int, int) to service_role;
grant execute on function public.order_record_payment(uuid, text, text, int, text) to service_role;

-- ─── Expiry ──────────────────────────────────────────────────────────────────────────────────
create or replace function private.sweep_expired() returns void
language plpgsql security definer set search_path = '' as $$
declare
  o record;
begin
  delete from public.stock_holds where kind = 'bag' and expires_at < now() - interval '1 minute';
  update public.carts set holds_expire_at = null
  where status = 'active' and holds_expire_at < now() - interval '1 minute';
  delete from private.rate_windows where window_start < now() - interval '1 hour';
  delete from private.bag_handoffs where expires_at < now();
  -- Unpaid orders past their payment window give their stock back.
  for o in
    update public.orders set status = 'expired'
    where status = 'awaiting_payment' and payment_expires_at < now() - interval '1 minute'
    returning id
  loop
    delete from public.stock_holds where order_id = o.id;
    insert into public.order_events (order_id, kind, status) values (o.id, 'expired', 'expired');
  end loop;
end $$;

-- ─── Access ──────────────────────────────────────────────────────────────────────────────────
alter table public.orders enable row level security;
alter table public.order_lines enable row level security;
alter table public.order_events enable row level security;
alter table public.payments enable row level security;
grant select on public.orders, public.order_lines, public.order_events to authenticated;
grant select on public.payments to authenticated;

create policy orders_own_read on public.orders for select to authenticated
  using ((user_id = (select auth.uid()) and private.is_account()) or private.staff_can('{order_handler}'));
create policy order_lines_own_read on public.order_lines for select to authenticated
  using (exists (select 1 from public.orders o where o.id = order_id
                 and ((o.user_id = (select auth.uid()) and private.is_account()) or private.staff_can('{order_handler}'))));
create policy order_events_own_read on public.order_events for select to authenticated
  using (exists (select 1 from public.orders o where o.id = order_id
                 and ((o.user_id = (select auth.uid()) and private.is_account()) or private.staff_can('{order_handler}'))));
create policy payments_staff_read on public.payments for select to authenticated
  using (private.staff_can('{order_handler}'));

-- Tracking updates live on web and app.
alter publication supabase_realtime add table public.orders;
