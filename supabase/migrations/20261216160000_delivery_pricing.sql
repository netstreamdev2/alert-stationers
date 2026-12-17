-- Courier delivery pricing. One standard fee, free from a goods total, plus two surcharges the shopper
-- sees before paying: a large or heavy order (by shipping weight: the weight or the size, whichever
-- the courier charges by) and an outlying area (The Courier Guy serves the address on its "Regional"
-- services). The store's server works the charge out with the shared rule (@alert/core/delivery) and
-- records each part on the order. What the courier itself charges is kept beside it, for staff only,
-- so the owner can see what delivery really costs. Every amount here is a TEST value until the client
-- sets them (C3 to C6); the owner changes them in the admin's settings.
--
-- Packing records each box's size and scale weight. A courier order can't be marked packed without
-- them, the booking sends them to the courier, and the product weights the bag estimates from are
-- nudged towards what the boxes really weighed (guessed and learned weights only, never staff's).

-- ─── The owner's delivery settings ──────────────────────────────────────────────────────────────
-- Large or heavy bands: [{"overKg": 15, "cents": 10000}, ...]. At most four, weights and amounts
-- strictly rising. The highest band an order's shipping weight passes applies (not the sum).
create function private.valid_heavy_bands(p jsonb) returns boolean
language plpgsql immutable set search_path = '' as $$
declare
  b jsonb;
  kg numeric;
  cents numeric;
  prev_kg numeric := 0;
  prev_cents numeric := 0;
begin
  if p is null or jsonb_typeof(p) <> 'array' or jsonb_array_length(p) > 4 then
    return false;
  end if;
  for b in select value from jsonb_array_elements(p) loop
    if jsonb_typeof(b) is distinct from 'object'
       or jsonb_typeof(b -> 'overKg') is distinct from 'number'
       or jsonb_typeof(b -> 'cents') is distinct from 'number'
       or (select count(*) from jsonb_object_keys(b)) <> 2 then
      return false;
    end if;
    kg := (b ->> 'overKg')::numeric;
    cents := (b ->> 'cents')::numeric;
    if kg <= prev_kg or kg > 1000 or kg <> round(kg, 1)
       or cents <= prev_cents or cents > 1000000 or cents <> trunc(cents) then
      return false;
    end if;
    prev_kg := kg;
    prev_cents := cents;
  end loop;
  return true;
end $$;
-- A check constraint runs as whoever writes the row: the owner, through the admin.
grant execute on function private.valid_heavy_bands(jsonb) to authenticated;

alter table public.shop_settings
  add column delivery_fee_cents int not null default 8000 check (delivery_fee_cents between 0 and 100000),
  add column free_delivery_from_cents int default 75000 check (free_delivery_from_cents between 0 and 10000000),
  add column heavy_bands jsonb not null default '[{"overKg": 15, "cents": 10000}, {"overKg": 30, "cents": 30000}]'
    check (private.valid_heavy_bands(heavy_bands)),
  add column remote_surcharge_cents int not null default 5000 check (remote_surcharge_cents between 0 and 100000);
comment on column public.shop_settings.delivery_fee_cents is 'The standard courier delivery fee, incl. VAT (TEST value until C3).';
comment on column public.shop_settings.free_delivery_from_cents is
  'Goods total (incl. VAT) from which the standard fee is waived. Null: delivery is never free. Surcharges still apply.';
comment on column public.shop_settings.heavy_bands is
  'Large or heavy order surcharges by shipping weight: [{overKg, cents}], rising. The highest band passed applies.';
comment on column public.shop_settings.remote_surcharge_cents is
  'Added when the courier serves the address on its regional (outlying area) services. 0: no surcharge.';

-- ─── Where a product's weight came from ─────────────────────────────────────────────────────────
-- estimate: guessed from the product's name; learned: nudged by packed boxes; staff: typed in.
alter table public.products
  add column weight_source text check (weight_source in ('estimate', 'learned', 'staff')),
  add column weight_boxes int not null default 0 check (weight_boxes >= 0);
comment on column public.products.weight_source is
  'Where weight_grams and dimensions_mm came from: estimate (from the name), learned (from packed boxes) or staff.';
comment on column public.products.weight_boxes is 'How many packed boxes have adjusted a learned weight.';
update public.products set weight_source = 'staff' where weight_grams is not null;
alter table public.products add constraint products_weight_source check ((weight_grams is null) = (weight_source is null));

-- A weight or size typed in by staff is theirs: it becomes "staff", and learning leaves it alone.
-- The learning and the weight loader set alert.weight_writer and say where theirs came from.
create function private.products_weight_source() returns trigger
language plpgsql set search_path = '' as $$
begin
  if new.weight_grams is null then
    new.weight_source := null;
    new.weight_boxes := 0;
  elsif coalesce(current_setting('alert.weight_writer', true), '') = 'on' then
    null;
  elsif tg_op = 'INSERT' then
    new.weight_source := coalesce(new.weight_source, 'staff');
  elsif (new.weight_grams is distinct from old.weight_grams or new.dimensions_mm is distinct from old.dimensions_mm)
        and new.weight_source is not distinct from old.weight_source then
    new.weight_source := 'staff';
    new.weight_boxes := 0;
  end if;
  return new;
end $$;
revoke execute on function private.products_weight_source() from public, anon, authenticated;
create trigger products_weight_source before insert or update on public.products
  for each row execute function private.products_weight_source();

-- ─── Delivery on the order ──────────────────────────────────────────────────────────────────────
-- delivery_cents stays the whole delivery charge; these say which parts of it were surcharges.
alter table public.orders
  add column delivery_heavy_cents int not null default 0 check (delivery_heavy_cents >= 0),
  add column delivery_remote_cents int not null default 0 check (delivery_remote_cents >= 0),
  add column shipping_kg numeric(7, 1) check (shipping_kg >= 0),
  add column weights_learned_at timestamptz;
alter table public.orders
  add constraint orders_delivery_parts check (delivery_heavy_cents + delivery_remote_cents <= delivery_cents),
  add constraint orders_collect_no_delivery check (fulfilment <> 'collect' or delivery_cents = 0);
comment on column public.orders.delivery_heavy_cents is 'Of delivery_cents, the large or heavy order surcharge.';
comment on column public.orders.delivery_remote_cents is 'Of delivery_cents, the outlying area surcharge.';
comment on column public.orders.shipping_kg is 'The shipping weight the delivery was priced on (estimated at checkout).';
comment on column public.orders.weights_learned_at is 'When this order''s packed boxes adjusted product weights (once only).';

-- What the courier charges: staff only, never on the shopper's order.
create table public.delivery_costs (
  order_id uuid primary key references public.orders (id) on delete cascade,
  -- The courier's price at checkout for the estimated boxes (incl. VAT), and its service.
  quote_cents int check (quote_cents >= 0),
  quote_service text check (char_length(quote_service) <= 80),
  -- The courier serves the address on its regional services; null if it couldn't be asked.
  regional boolean,
  -- What booking the packed boxes cost, and the weight the courier charged by.
  booked_cents int check (booked_cents >= 0),
  booked_kg numeric(7, 1) check (booked_kg >= 0),
  updated_at timestamptz not null default now()
);
create trigger delivery_costs_touch before update on public.delivery_costs
  for each row execute function private.touch_updated_at();
alter table public.delivery_costs enable row level security;
grant select on public.delivery_costs to authenticated;
create policy delivery_costs_read on public.delivery_costs for select to authenticated
  using (private.staff_can('{order_handler}'));

-- ─── Creating an order: the delivery's parts ────────────────────────────────────────────────────
drop function public.order_create(uuid, text, text, text, jsonb, jsonb, jsonb, int, int, boolean, uuid);

-- p_delivery (courier orders, from the store's server): {heavyCents, remoteCents, shippingKg,
-- quoteCents, quoteService, regional}. The server works the charge out; this records it, checks
-- the parts add up, and keeps the courier's price where only staff see it.
create function public.order_create(
  p_user uuid, p_channel text, p_fulfilment text, p_payment text, p_contact jsonb, p_address jsonb,
  p_lines jsonb, p_delivery_cents int, p_payment_minutes int default 30, p_use_wallet boolean default false,
  p_collect_location uuid default null, p_delivery jsonb default null
) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  cart uuid;
  subtotal int;
  new_order public.orders;
  bad int;
  balance int;
  applied int := 0;
  paid boolean := false;
  heavy int := 0;
  remote int := 0;
  kg numeric;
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
  -- Collection names a store that offers it right now, and costs nothing; delivery names none.
  if p_fulfilment = 'collect' then
    if not exists (select 1 from public.locations where id = p_collect_location and kind = 'store' and active and collects) then
      raise exception 'Choose a store to collect from' using errcode = 'PT422';
    end if;
    if p_delivery_cents <> 0 or p_delivery is not null then
      raise exception 'Collection has no delivery charge' using errcode = 'PT422';
    end if;
  elsif p_collect_location is not null then
    raise exception 'A delivery has no collection store' using errcode = 'PT422';
  end if;
  if p_delivery is not null then
    if jsonb_typeof(p_delivery) <> 'object' then
      raise exception 'Invalid delivery details' using errcode = 'PT422';
    end if;
    heavy := coalesce((p_delivery ->> 'heavyCents')::int, 0);
    remote := coalesce((p_delivery ->> 'remoteCents')::int, 0);
    kg := (p_delivery ->> 'shippingKg')::numeric;
    if heavy < 0 or remote < 0 or heavy + remote > p_delivery_cents then
      raise exception 'The delivery''s parts don''t add up' using errcode = 'PT422';
    end if;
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
  full join (select * from public.cart_lines where cart_id = cart) cl on cl.variant_id = want.variant_id
  left join public.stock_holds h on h.cart_id = cart and h.kind = 'bag' and h.variant_id = cl.variant_id
  where want.variant_id is null or cl.variant_id is null or want.qty <> cl.qty
     or h.id is null or h.qty < cl.qty or h.expires_at <= clock_timestamp();
  if bad > 0 then
    raise exception 'Your bag changed. Check it, then try again.' using errcode = 'PT409';
  end if;

  select sum((l ->> 'qty')::int * (l ->> 'unit_price_cents')::int) into subtotal from jsonb_array_elements(p_lines) l;

  insert into public.orders (user_id, channel, fulfilment, payment_method, contact, address, collect_location_id,
                             subtotal_cents, delivery_cents, total_cents, payment_expires_at,
                             delivery_heavy_cents, delivery_remote_cents, shipping_kg)
  values (p_user, p_channel, p_fulfilment, p_payment, p_contact, p_address, p_collect_location,
          subtotal, p_delivery_cents, subtotal + p_delivery_cents,
          clock_timestamp() + make_interval(mins => p_payment_minutes),
          heavy, remote, kg)
  returning * into new_order;

  -- What the courier quoted, for staff only.
  if p_delivery is not null and (p_delivery ? 'quoteCents' or p_delivery ? 'regional') then
    insert into public.delivery_costs (order_id, quote_cents, quote_service, regional)
    values (new_order.id, (p_delivery ->> 'quoteCents')::int, left(p_delivery ->> 'quoteService', 80),
            (p_delivery ->> 'regional')::boolean);
  end if;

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

  -- The wallet, if asked: the balance as it is now, under the customer's wallet lock.
  if p_use_wallet then
    perform private.wallet_lock(p_user);
    select coalesce(sum(cents), 0) into balance from public.wallet_entries where user_id = p_user;
    applied := private.wallet_to_apply(new_order.total_cents, balance);
    if applied > 0 then
      update public.orders set wallet_cents = applied where id = new_order.id;
      perform private.wallet_spend(p_user, new_order.id, new_order.number, applied);
      if applied = new_order.total_cents then
        insert into public.payments (order_id, provider, provider_ref, amount_cents, outcome)
        values (new_order.id, 'wallet', new_order.number, applied, 'paid');
        perform private.order_mark_paid(new_order.id, 'wallet');
        paid := true;
      end if;
    end if;
  end if;

  return jsonb_build_object('id', new_order.id, 'number', new_order.number, 'totalCents', new_order.total_cents,
                            'walletCents', applied, 'dueCents', new_order.total_cents - applied, 'paid', paid,
                            'paymentExpiresAt', new_order.payment_expires_at);
end $$;

revoke execute on function public.order_create(uuid, text, text, text, jsonb, jsonb, jsonb, int, int, boolean, uuid, jsonb)
  from public, anon, authenticated;
grant execute on function public.order_create(uuid, text, text, text, jsonb, jsonb, jsonb, int, int, boolean, uuid, jsonb) to service_role;

-- ─── Asking the courier about an address ────────────────────────────────────────────────────────
-- Checkout asks The Courier Guy whether it serves an address on its regional services. Each ask
-- is a call to the courier, so each signed-in shopper gets a budget; guests can't ask.
create function public.delivery_check_quota() returns void
language plpgsql security definer set search_path = '' as $$
begin
  if (select auth.uid()) is null or coalesce(((select auth.jwt()) ->> 'is_anonymous')::boolean, true) then
    raise exception 'Sign in to check delivery to an address' using errcode = 'PT403';
  end if;
  perform private.rate_limit('delivery_check:' || (select auth.uid())::text, 30, interval '10 minutes');
end $$;
revoke execute on function public.delivery_check_quota() from public, anon;
grant execute on function public.delivery_check_quota() to authenticated;

-- ─── The boxes an order goes in ─────────────────────────────────────────────────────────────────
create table public.order_parcels (
  order_id uuid not null references public.orders (id) on delete cascade,
  position int not null check (position between 1 and 20),
  length_cm int not null check (length_cm between 1 and 300),
  width_cm int not null check (width_cm between 1 and 300),
  height_cm int not null check (height_cm between 1 and 300),
  -- On the scale, packing included.
  weight_grams int not null check (weight_grams between 10 and 70000),
  recorded_by uuid,
  recorded_at timestamptz not null default now(),
  primary key (order_id, position)
);
create trigger order_parcels_audit after insert or update or delete on public.order_parcels
  for each row execute function private.audit_row('order_id,position');
alter table public.order_parcels enable row level security;
grant select on public.order_parcels to authenticated;
-- Order handlers only. Every change goes through order_set_parcels.
create policy order_parcels_read on public.order_parcels for select to authenticated
  using (private.staff_can('{order_handler}'));

-- A whole number from a box's details, or a clear refusal.
create function private.parcel_int(e jsonb, p_key text, p_min int, p_max int, p_what text) returns int
language plpgsql immutable set search_path = '' as $$
declare
  v numeric;
begin
  if jsonb_typeof(e -> p_key) is distinct from 'number' then
    raise exception 'Give each box''s %', p_what using errcode = 'PT422';
  end if;
  v := (e ->> p_key)::numeric;
  if v <> trunc(v) or v < p_min or v > p_max then
    raise exception 'A box''s % must be between % and %', p_what, p_min, p_max using errcode = 'PT422';
  end if;
  return v::int;
end $$;
revoke execute on function private.parcel_int(jsonb, text, int, int, text) from public, anon, authenticated;

-- Staff record the boxes as they pack: [{lengthCm, widthCm, heightCm, weightGrams}], replacing any
-- recorded before. Allowed while packing, and after "packed" until the courier is booked.
create function public.order_set_parcels(p_order uuid, p_parcels jsonb) returns int
language plpgsql security definer set search_path = '' as $$
declare
  o public.orders;
  e jsonb;
  n int := 0;
begin
  if not private.staff_can('{order_handler}') then
    raise exception 'Weighing boxes needs an MFA-verified order handler' using errcode = 'PT403';
  end if;
  select * into o from public.orders where id = p_order for update;
  if not found then
    raise exception 'No such order' using errcode = 'PT404';
  end if;
  if o.fulfilment <> 'courier' then
    raise exception 'Only courier orders are boxed for the courier' using errcode = 'PT422';
  end if;
  if o.status not in ('paid', 'packed') then
    raise exception 'This order isn''t being packed' using errcode = 'PT409';
  end if;
  if exists (select 1 from public.shipments where order_id = p_order and status not in ('failed', 'cancelled')) then
    raise exception 'The courier is already booked with these boxes' using errcode = 'PT409';
  end if;
  if jsonb_typeof(p_parcels) is distinct from 'array' or jsonb_array_length(p_parcels) not between 1 and 20 then
    raise exception 'Give each box''s size and weight (1 to 20 boxes)' using errcode = 'PT422';
  end if;

  delete from public.order_parcels where order_id = p_order;
  for e in select value from jsonb_array_elements(p_parcels) loop
    if jsonb_typeof(e) is distinct from 'object' then
      raise exception 'Give each box''s size and weight' using errcode = 'PT422';
    end if;
    n := n + 1;
    insert into public.order_parcels (order_id, position, length_cm, width_cm, height_cm, weight_grams, recorded_by)
    values (p_order, n,
            private.parcel_int(e, 'lengthCm', 1, 300, 'length (cm)'),
            private.parcel_int(e, 'widthCm', 1, 300, 'width (cm)'),
            private.parcel_int(e, 'heightCm', 1, 300, 'height (cm)'),
            private.parcel_int(e, 'weightGrams', 10, 70000, 'weight (g)'),
            (select auth.uid()));
  end loop;
  -- Touch the order, so other screens on it (the admin, the handheld) refresh.
  update public.orders set updated_at = now() where id = p_order;
  perform private.audit_event('order_set_parcels', 'orders', o.number, jsonb_build_object('parcels', p_parcels));
  return n;
end $$;
revoke execute on function public.order_set_parcels(uuid, jsonb) from public, anon;
grant execute on function public.order_set_parcels(uuid, jsonb) to authenticated;

-- ─── Learning product weights from packed boxes ─────────────────────────────────────────────────
-- Once per order, when it's packed. What the goods really weighed is the boxes' scale weight less
-- 300 g of packing each (the same allowance the bag's estimate adds: PACKING_GRAMS in
-- @alert/core/courier). Staff-typed weights are taken as right; the rest of the difference is
-- shared among the guessed and learned weights in the box, in proportion to their share of it, and
-- each moves half way there. One box can change a weight by at most half or double it, and a box
-- five times off (likelier a slip on the scale than that many wrong guesses) teaches nothing.
-- What went in an order's boxes: every counted pick, the ordered item or the alternative chosen
-- instead, by product, with the weight the product has now.
create function private.boxed_goods(p_order uuid)
returns table (product_id uuid, qty numeric, w numeric, src text)
language sql stable security definer set search_path = '' as $$
  select p.id, sum(k.qty)::numeric, p.weight_grams::numeric, p.weight_source
  from public.order_picks k
  join public.order_lines l on l.order_id = k.order_id and l.position = k.position
  left join public.order_shortfalls s on s.order_id = k.order_id and s.position = k.position
  join public.variants v on v.id = case when k.alternative then s.alternative_variant_id else l.variant_id end
  join public.products p on p.id = v.product_id
  where k.order_id = p_order and k.qty > 0
  group by p.id, p.weight_grams, p.weight_source
$$;
revoke execute on function private.boxed_goods(uuid) from public, anon, authenticated;

create function private.learn_weights(p_order uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  boxes int;
  gross bigint;
  goods numeric;
  missing int;
  trusted numeric;
  untrusted numeric;
  ratio numeric;
begin
  update public.orders set weights_learned_at = now() where id = p_order and weights_learned_at is null;
  if not found then
    return;
  end if;
  select count(*), coalesce(sum(weight_grams), 0) into boxes, gross from public.order_parcels where order_id = p_order;
  if boxes = 0 then
    return;
  end if;

  select count(*) filter (where b.w is null),
         coalesce(sum(b.qty * b.w) filter (where b.src = 'staff'), 0),
         coalesce(sum(b.qty * b.w) filter (where b.src in ('estimate', 'learned')), 0)
  into missing, trusted, untrusted
  from private.boxed_goods(p_order) b;
  goods := gross - boxes * 300;
  -- Nothing to learn from: a product with no weight at all, or too little guessed weight in the box
  -- to tell its error from the scale's.
  if missing > 0 or untrusted <= 0 or untrusted < 0.25 * (trusted + untrusted) then
    return;
  end if;
  ratio := (goods - trusted) / untrusted;
  if ratio < 0.2 or ratio > 5 then
    return;
  end if;
  ratio := least(greatest(ratio, 0.5), 2.0);

  perform set_config('alert.weight_writer', 'on', true);
  update public.products p
  set weight_grams = greatest(1, round(b.w * (1 + 0.5 * (b.qty * b.w / untrusted) * (ratio - 1))))::int,
      weight_source = 'learned',
      weight_boxes = p.weight_boxes + 1
  from private.boxed_goods(p_order) b
  where p.id = b.product_id and b.src in ('estimate', 'learned');
  perform set_config('alert.weight_writer', '', true);
end $$;
revoke execute on function private.learn_weights(uuid) from public, anon, authenticated;

-- ─── Packing: a courier order needs its boxes weighed ──────────────────────────────────────────
create or replace function public.order_advance(p_order uuid, p_expected public.order_status, p_note text default null)
returns public.order_status
language plpgsql security definer set search_path = '' as $$
declare
  o public.orders;
  next_status public.order_status;
  left_to_pick int;
begin
  if not private.staff_can('{order_handler}') then
    raise exception 'Order updates need an MFA-verified order handler' using errcode = 'PT403';
  end if;
  perform private.settle_shortfalls(p_order);
  select * into o from public.orders where id = p_order for update;
  if not found then
    raise exception 'No such order' using errcode = 'PT404';
  end if;
  if o.status <> p_expected then
    raise exception 'Someone else updated this order. Reload to see where it is.' using errcode = 'PT409';
  end if;
  if o.status = 'paid' and exists (select 1 from public.order_shortfalls where order_id = p_order and resolved_at is null) then
    raise exception 'Some missing items are still waiting for the customer or for stock' using errcode = 'PT409';
  end if;
  if o.status = 'paid' and exists (
    select 1 from public.order_lines l
    where l.order_id = p_order and l.short_qty > 0
      and not exists (select 1 from public.order_shortfalls s where s.order_id = p_order and s.position = l.position)
  ) then
    raise exception 'Some items were short when the payment landed. Report them so the customer can choose.' using errcode = 'PT409';
  end if;
  if o.status = 'paid' then
    left_to_pick := private.picking_left(p_order);
    if left_to_pick > 0 then
      raise exception '% still to pick. Count every item into the box first.',
        case when left_to_pick = 1 then '1 line is' else left_to_pick || ' lines are' end using errcode = 'PT409';
    end if;
  end if;
  if o.status = 'paid' and o.fulfilment = 'courier'
     and not exists (select 1 from public.order_parcels where order_id = p_order) then
    raise exception 'Weigh the box first: its size and weight go to the courier.' using errcode = 'PT409';
  end if;
  next_status := private.order_next_status(o.fulfilment, o.status);
  if next_status is null then
    raise exception 'This order can''t move on from %', o.status using errcode = 'PT422';
  end if;

  update public.orders set status = next_status where id = p_order;
  insert into public.order_events (order_id, kind, status, note, actor)
  values (p_order, 'status', next_status, nullif(trim(p_note), ''), (select auth.uid()));
  perform private.audit_event('order_advance', 'orders', o.number,
    jsonb_build_object('from', o.status, 'to', next_status, 'note', p_note));
  if next_status = 'packed' and o.fulfilment = 'courier' then
    perform private.learn_weights(p_order);
  end if;
  return next_status;
end $$;

-- ─── Booking: the packed boxes, and what the courier charged ───────────────────────────────────
create or replace function public.shipment_begin(p_order uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  o public.orders;
  from_id uuid;
  store public.locations;
  new_id uuid;
begin
  if not private.staff_can('{order_handler}') then
    raise exception 'Booking a courier needs an MFA-verified order handler' using errcode = 'PT403';
  end if;
  select * into o from public.orders where id = p_order for update;
  if not found then
    raise exception 'No such order' using errcode = 'PT404';
  end if;
  if o.fulfilment <> 'courier' then
    raise exception 'This order is collected from a store' using errcode = 'PT422';
  end if;
  if o.status <> 'packed' then
    raise exception 'Book the courier once the order is packed' using errcode = 'PT409';
  end if;
  select courier_from_location_id into from_id from public.shop_settings;
  select * into store from public.locations where id = from_id and active;
  if not found then
    raise exception 'Choose the store courier orders leave from, in Settings' using errcode = 'PT422';
  end if;
  -- A booking the server never finished (it stopped mid-call) stops blocking after 10 minutes.
  update public.shipments set status = 'failed', problem = 'The booking didn''t finish. Try again.'
  where order_id = p_order and status = 'booking' and created_at < now() - interval '10 minutes';
  if exists (select 1 from public.shipments where order_id = p_order and status not in ('failed', 'cancelled')) then
    raise exception 'This order already has a courier booking' using errcode = 'PT409';
  end if;

  insert into public.shipments (order_id, from_location_id, booked_by)
  values (p_order, store.id, (select auth.uid()))
  returning id into new_id;
  perform private.audit_event('shipment_begin', 'shipments', o.number, jsonb_build_object('shipment', new_id));

  return jsonb_build_object(
    'shipmentId', new_id,
    'order', jsonb_build_object('id', o.id, 'number', o.number, 'contact', o.contact, 'address', o.address,
                                'subtotalCents', o.subtotal_cents),
    'from', jsonb_build_object('name', store.name, 'street', store.street, 'suburb', store.suburb, 'city', store.city,
                               'province', store.province, 'postalCode', store.postal_code, 'phone', store.phone),
    'lines', (
      select coalesce(jsonb_agg(jsonb_build_object(
        'qty', l.qty - l.short_qty, 'name', l.name, 'weightGrams', p.weight_grams, 'dimensionsMm', p.dimensions_mm
      ) order by l.position), '[]')
      from public.order_lines l
      left join public.variants v on v.id = l.variant_id
      left join public.products p on p.id = v.product_id
      where l.order_id = o.id and l.qty - l.short_qty > 0
    ),
    -- The boxes as packed and weighed; the server books these, not an estimate.
    'parcels', (
      select coalesce(jsonb_agg(jsonb_build_object(
        'lengthCm', length_cm, 'widthCm', width_cm, 'heightCm', height_cm, 'weightGrams', weight_grams
      ) order by position), '[]')
      from public.order_parcels where order_id = o.id
    )
  );
end $$;

drop function public.shipment_booked(uuid, text, text, text, text, jsonb);
-- The server, after the courier accepted the booking: what it cost and the weight it charged by
-- go to delivery_costs (staff only).
create function public.shipment_booked(p_shipment uuid, p_provider text, p_provider_ref text, p_tracking_ref text,
                                       p_service text, p_parcels jsonb, p_cost_cents int default null,
                                       p_charged_kg numeric default null) returns void
language plpgsql security definer set search_path = '' as $$
declare
  oid uuid;
begin
  update public.shipments
  set status = 'booked', provider = p_provider, provider_ref = p_provider_ref, tracking_ref = p_tracking_ref,
      service = p_service, parcels = p_parcels, checked_at = now()
  where id = p_shipment and status = 'booking'
  returning order_id into oid;
  if not found then
    raise exception 'No booking in progress' using errcode = 'PT409';
  end if;
  insert into public.shipment_events (shipment_id, at, status, description)
  values (p_shipment, now(), 'booked', 'Booked with the courier');
  if p_cost_cents is not null or p_charged_kg is not null then
    insert into public.delivery_costs (order_id, booked_cents, booked_kg)
    values (oid, p_cost_cents, round(p_charged_kg, 1))
    on conflict (order_id) do update set booked_cents = excluded.booked_cents, booked_kg = excluded.booked_kg;
  end if;
end $$;
revoke execute on function public.shipment_booked(uuid, text, text, text, text, jsonb, int, numeric) from public, anon, authenticated;
grant execute on function public.shipment_booked(uuid, text, text, text, text, jsonb, int, numeric) to service_role;
