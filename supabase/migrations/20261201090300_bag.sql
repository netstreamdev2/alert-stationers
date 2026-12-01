-- The bag: server-side carts whose lines hold stock for 30 minutes.
--
-- Invariants:
-- * An active bag line is fully held: cart_lines.qty = its hold's qty, until the bag's holds
--   expire. After that the line stays in the bag but is unheld until the next bag operation or
--   refresh re-checks it (and reduces or removes it if the stock has gone).
-- * Two shoppers can never hold the same unit. Every hold decision is made while holding the row
--   lock on stock_levels (variant, location), and compares expiry with clock_timestamp(), which
--   only moves forward across those serialised transactions.
-- * Lock order is always: the cart row, then stock_levels rows in variant_id order. Every function
--   that takes both follows it, so bag operations can't deadlock each other.
-- * Clients never write these tables. They call bag_set_line / bag_refresh / bag_get.

create type public.cart_status as enum ('active', 'converted', 'abandoned');
create type public.hold_kind as enum ('bag', 'order');

create table public.carts (
  id uuid primary key default gen_random_uuid(),
  -- Guests are Supabase anonymous users, so a guest bag has a real owner from the first tap and
  -- keeps it when the guest creates an account.
  owner_id uuid not null references auth.users (id) on delete cascade,
  status public.cart_status not null default 'active',
  holds_expire_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create unique index carts_one_active_per_owner on public.carts (owner_id) where status = 'active';

create table public.cart_lines (
  cart_id uuid not null references public.carts (id) on delete cascade,
  variant_id uuid not null references public.variants (id) on delete restrict,
  qty int not null check (qty between 1 and 999),
  added_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (cart_id, variant_id)
);

create table public.stock_holds (
  id uuid primary key default gen_random_uuid(),
  variant_id uuid not null,
  location_id uuid not null,
  kind public.hold_kind not null,
  cart_id uuid references public.carts (id) on delete cascade,
  qty int not null check (qty > 0),
  expires_at timestamptz not null,
  created_at timestamptz not null default now(),
  foreign key (variant_id, location_id) references public.stock_levels (variant_id, location_id) on delete restrict,
  check ((kind = 'bag') = (cart_id is not null))
);
create unique index stock_holds_one_per_bag_line on public.stock_holds (cart_id, variant_id) where kind = 'bag';
create index stock_holds_by_sku on public.stock_holds (variant_id, location_id, expires_at);
create index stock_holds_by_expiry on public.stock_holds (expires_at);

-- Units of a SKU at a location held by anyone other than p_cart, right now.
create function private.held_by_others(p_variant uuid, p_location uuid, p_cart uuid) returns int
language sql volatile security definer set search_path = '' as $$
  select coalesce(sum(h.qty), 0)::int
  from public.stock_holds h
  where h.variant_id = p_variant
    and h.location_id = p_location
    and h.expires_at > clock_timestamp()
    and h.cart_id is distinct from p_cart
$$;

-- ─── Availability for shoppers ───────────────────────────────────────────────────────────────
-- What anyone could add to their bag right now. Null ids = every active variant. Never returns
-- on-hand figures, holds or buffers, only the sellable number.
create function public.get_availability(p_variant_ids uuid[] default null)
returns table (variant_id uuid, available int)
language plpgsql stable security definer set search_path = '' as $$
begin
  if p_variant_ids is not null and cardinality(p_variant_ids) > 500 then
    raise exception 'Ask for at most 500 variants at a time' using errcode = 'PT422';
  end if;
  return query
    select v.id,
           greatest(coalesce(l.on_hand, 0) - coalesce(h.held, 0) - p.online_buffer, 0)::int
    from public.variants v
    join public.products p on p.id = v.product_id and p.status = 'active'
    left join public.stock_levels l on l.variant_id = v.id and l.location_id = private.online_location()
    left join lateral (
      select sum(s.qty) as held
      from public.stock_holds s
      where s.variant_id = v.id and s.location_id = l.location_id and s.expires_at > now()
    ) h on true
    where v.active and (p_variant_ids is null or v.id = any (p_variant_ids));
end $$;
revoke execute on function public.get_availability(uuid[]) from public;
grant execute on function public.get_availability(uuid[]) to anon, authenticated;

-- ─── Bag internals ───────────────────────────────────────────────────────────────────────────
create function private.bag_snapshot(p_cart uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'cartId', c.id,
    'holdsExpireAt', c.holds_expire_at,
    'lines', coalesce(
      jsonb_agg(
        jsonb_build_object(
          'variantId', l.variant_id,
          'sku', v.sku,
          'productSlug', p.slug,
          'option', v.option_key,
          'qty', l.qty,
          'held', coalesce(h.qty >= l.qty and h.expires_at > now(), false)
        )
        order by l.added_at, l.variant_id
      ) filter (where l.variant_id is not null),
      '[]'::jsonb
    )
  )
  from public.carts c
  left join public.cart_lines l on l.cart_id = c.id
  left join public.variants v on v.id = l.variant_id
  left join public.products p on p.id = v.product_id
  left join public.stock_holds h on h.cart_id = c.id and h.variant_id = l.variant_id and h.kind = 'bag'
  where c.id = p_cart
  group by c.id
$$;

-- The caller's active cart, created if needed, and locked for this transaction.
create function private.lock_active_cart(p_owner uuid, p_create boolean) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  cart uuid;
begin
  if p_create then
    insert into public.carts (owner_id) values (p_owner)
    on conflict (owner_id) where status = 'active' do nothing;
  end if;
  select id into cart from public.carts
  where owner_id = p_owner and status = 'active'
  for update;
  return cart;
end $$;

-- Re-checks every line of a locked cart, with one line optionally changed to p_target units
-- (0 removes it), and re-holds the whole bag for another bag_hold_minutes.
-- Returns notices for the changed line and any line that had to shrink or go.
create function private.bag_apply(p_cart uuid, p_variant uuid, p_target int) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  s public.shop_settings;
  loc uuid := private.online_location();
  is_guest boolean := coalesce(((select auth.jwt()) ->> 'is_anonymous')::boolean, false);
  expires timestamptz;
  others_units int;
  others_lines int;
  line record;
  want int;
  got int;
  reason text;
  notices jsonb := '[]'::jsonb;
  any_held boolean := false;
begin
  select * into strict s from public.shop_settings;

  -- Lock every stock row this bag touches, in variant order (see the lock order note above).
  perform 1
  from public.stock_levels sl
  where sl.location_id = loc
    and sl.variant_id in (
      select cl.variant_id from public.cart_lines cl where cl.cart_id = p_cart
      union
      select p_variant where p_variant is not null
    )
  order by sl.variant_id
  for update;

  -- Expiry is measured after the locks are held, so it can't go backwards between transactions.
  expires := clock_timestamp() + make_interval(mins => s.bag_hold_minutes);

  select coalesce(sum(cl.qty), 0), count(*) into others_units, others_lines
  from public.cart_lines cl
  where cl.cart_id = p_cart and cl.variant_id is distinct from p_variant;

  for line in
    with wanted as (
      select cl.variant_id, cl.qty, false as changed
      from public.cart_lines cl
      where cl.cart_id = p_cart and cl.variant_id is distinct from p_variant
      union all
      select p_variant, p_target, true where p_variant is not null
    )
    select w.variant_id, w.qty, w.changed, v.sku,
           (p.status = 'active' and v.active) as on_sale,
           coalesce(p.max_per_bag, s.default_max_per_item) as per_item,
           p.online_buffer,
           exists (select 1 from public.cart_lines x where x.cart_id = p_cart and x.variant_id = w.variant_id) as existed,
           (select l.on_hand from public.stock_levels l where l.variant_id = w.variant_id and l.location_id = loc) as on_hand
    from wanted w
    join public.variants v on v.id = w.variant_id
    join public.products p on p.id = v.product_id
    order by w.variant_id
  loop
    want := line.qty;
    reason := 'ok';

    if want > 0 and not line.on_sale then
      want := 0;
      reason := 'unavailable';
    end if;
    if want > line.per_item then
      want := line.per_item;
      reason := 'item_limit';
    end if;
    if line.changed and want > 0 and not line.existed and others_lines >= s.max_bag_lines then
      want := 0;
      reason := 'bag_full';
    end if;
    if line.changed and others_units + want >
        (case when is_guest then s.max_bag_units_guest else s.max_bag_units_account end) then
      want := greatest((case when is_guest then s.max_bag_units_guest else s.max_bag_units_account end) - others_units, 0);
      reason := 'bag_limit';
    end if;

    got := 0;
    if want > 0 and loc is not null and line.on_hand is not null then
      -- Expired bag holds for this SKU are dead weight; clear them while we hold the lock.
      delete from public.stock_holds
      where variant_id = line.variant_id and location_id = loc and kind = 'bag'
        and expires_at <= clock_timestamp();
      got := least(want, greatest(
        line.on_hand - private.held_by_others(line.variant_id, loc, p_cart) - line.online_buffer, 0));
    end if;
    if got < want then
      reason := case when got = 0 then 'out_of_stock' else 'low_stock' end;
    end if;

    if got = 0 then
      delete from public.stock_holds where cart_id = p_cart and variant_id = line.variant_id and kind = 'bag';
      delete from public.cart_lines where cart_id = p_cart and variant_id = line.variant_id;
    else
      insert into public.cart_lines (cart_id, variant_id, qty)
      values (p_cart, line.variant_id, got)
      on conflict (cart_id, variant_id) do update
        set qty = excluded.qty,
            updated_at = case when public.cart_lines.qty = excluded.qty then public.cart_lines.updated_at else now() end;
      insert into public.stock_holds (variant_id, location_id, kind, cart_id, qty, expires_at)
      values (line.variant_id, loc, 'bag', p_cart, got, expires)
      on conflict (cart_id, variant_id) where kind = 'bag' do update
        set qty = excluded.qty, expires_at = excluded.expires_at, location_id = excluded.location_id;
      any_held := true;
    end if;

    if line.changed or got < line.qty then
      notices := notices || jsonb_build_object(
        'variantId', line.variant_id,
        'sku', line.sku,
        'requested', line.qty,
        'qty', got,
        'reason', reason
      );
    end if;
  end loop;

  update public.carts
  set holds_expire_at = case when any_held then expires end,
      updated_at = now()
  where id = p_cart;

  return private.bag_snapshot(p_cart) || jsonb_build_object('notices', notices);
end $$;

-- ─── Bag API ─────────────────────────────────────────────────────────────────────────────────
create function private.require_user() returns uuid
language plpgsql stable set search_path = '' as $$
declare
  uid uuid := (select auth.uid());
begin
  if uid is null then
    raise exception 'A session is required' using errcode = 'PT401';
  end if;
  return uid;
end $$;

create function private.empty_bag() returns jsonb
language sql immutable set search_path = '' as $$
  select jsonb_build_object('cartId', null, 'holdsExpireAt', null, 'lines', '[]'::jsonb, 'notices', '[]'::jsonb)
$$;

-- Change one line. mode 'set' sets the quantity (0 removes the line); 'add' adds to it.
-- Always succeeds with what could be held, and says why if that's less than asked for.
create function public.bag_set_line(p_variant_id uuid, p_qty int, p_mode text default 'set')
returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := private.require_user();
  cart uuid;
  current_qty int;
  target int;
begin
  if p_variant_id is null or p_qty is null or p_mode is null
     or p_mode not in ('set', 'add')
     or p_qty < 0 or p_qty > 999
     or (p_mode = 'add' and p_qty = 0) then
    raise exception 'Invalid bag change' using errcode = 'PT422';
  end if;
  perform private.rate_limit('bag:' || uid, (select bag_ops_per_minute from public.shop_settings), interval '1 minute');

  cart := private.lock_active_cart(uid, p_qty > 0);
  if cart is null then
    return private.empty_bag();
  end if;

  select qty into current_qty from public.cart_lines where cart_id = cart and variant_id = p_variant_id;
  target := least(case p_mode when 'add' then coalesce(current_qty, 0) + p_qty else p_qty end, 999);

  if target = 0 and current_qty is null then
    return private.bag_snapshot(cart) || jsonb_build_object('notices', '[]'::jsonb);
  end if;
  return private.bag_apply(cart, p_variant_id, target);
end $$;

-- Re-check and re-hold the whole bag: on opening the bag, returning to the app, and before checkout.
create function public.bag_refresh() returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := private.require_user();
  cart uuid;
begin
  perform private.rate_limit('bag:' || uid, (select bag_ops_per_minute from public.shop_settings), interval '1 minute');
  cart := private.lock_active_cart(uid, false);
  if cart is null then
    return private.empty_bag();
  end if;
  return private.bag_apply(cart, null, null);
end $$;

-- Read the bag without changing anything.
create function public.bag_get() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  uid uuid := private.require_user();
  cart uuid;
begin
  select id into cart from public.carts where owner_id = uid and status = 'active';
  if cart is null then
    return private.empty_bag();
  end if;
  return private.bag_snapshot(cart) || jsonb_build_object('notices', '[]'::jsonb);
end $$;

revoke execute on function public.bag_set_line(uuid, int, text) from public;
revoke execute on function public.bag_refresh() from public;
revoke execute on function public.bag_get() from public;
grant execute on function public.bag_set_line(uuid, int, text) to authenticated;
grant execute on function public.bag_refresh() to authenticated;
grant execute on function public.bag_get() to authenticated;

-- ─── Access ──────────────────────────────────────────────────────────────────────────────────
-- Owners can read their own bag directly (and subscribe to it, so a change on one device shows
-- on the other). Nobody writes these tables except the functions above.
alter table public.carts enable row level security;
alter table public.cart_lines enable row level security;
alter table public.stock_holds enable row level security;
grant select on public.carts, public.cart_lines to authenticated;
grant select on public.stock_holds to authenticated;

create policy carts_owner_read on public.carts for select to authenticated
  using (owner_id = (select auth.uid()) or private.staff_can('{order_handler,stock_manager}'));
create policy cart_lines_owner_read on public.cart_lines for select to authenticated
  using (
    exists (select 1 from public.carts c where c.id = cart_id and c.owner_id = (select auth.uid()))
    or private.staff_can('{order_handler,stock_manager}')
  );
create policy stock_holds_staff_read on public.stock_holds for select to authenticated
  using (private.staff_can('{order_handler,stock_manager}'));

-- ─── Housekeeping ────────────────────────────────────────────────────────────────────────────
-- Correctness never depends on this: expired holds already don't count. It just keeps the
-- holds table small.
create extension if not exists pg_cron with schema pg_catalog;

create function private.sweep_expired() returns void
language sql security definer set search_path = '' as $$
  delete from public.stock_holds where kind = 'bag' and expires_at < now() - interval '1 minute';
  update public.carts set holds_expire_at = null
  where status = 'active' and holds_expire_at < now() - interval '1 minute';
  delete from private.rate_windows where window_start < now() - interval '1 hour';
$$;

select cron.schedule('sweep-expired-holds', '* * * * *', 'select private.sweep_expired()');
