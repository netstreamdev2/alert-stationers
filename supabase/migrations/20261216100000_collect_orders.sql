-- Collection orders name the store they're collected from. The shopper chooses it at checkout (web
-- or app); order_create checks it offers collection right now. Orders placed before stores existed
-- keep no store, so the rule applies to new orders only (NOT VALID).

alter table public.orders add column collect_location_id uuid references public.locations (id);
alter table public.orders add constraint orders_collect_store
  check (fulfilment <> 'collect' or collect_location_id is not null) not valid;
create index orders_collect_location on public.orders (collect_location_id) where collect_location_id is not null;
comment on column public.orders.collect_location_id is 'The store a collection order is collected from.';

drop function public.order_create(uuid, text, text, text, jsonb, jsonb, jsonb, int, int, boolean);

create function public.order_create(
  p_user uuid, p_channel text, p_fulfilment text, p_payment text, p_contact jsonb, p_address jsonb,
  p_lines jsonb, p_delivery_cents int, p_payment_minutes int default 30, p_use_wallet boolean default false,
  p_collect_location uuid default null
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
  -- Collection names a store that offers it right now; delivery names none.
  if p_fulfilment = 'collect' then
    if not exists (select 1 from public.locations where id = p_collect_location and kind = 'store' and active and collects) then
      raise exception 'Choose a store to collect from' using errcode = 'PT422';
    end if;
  elsif p_collect_location is not null then
    raise exception 'A delivery has no collection store' using errcode = 'PT422';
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
                             subtotal_cents, delivery_cents, total_cents, payment_expires_at)
  values (p_user, p_channel, p_fulfilment, p_payment, p_contact, p_address, p_collect_location,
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

revoke execute on function public.order_create(uuid, text, text, text, jsonb, jsonb, jsonb, int, int, boolean, uuid)
  from public, anon, authenticated;
grant execute on function public.order_create(uuid, text, text, text, jsonb, jsonb, jsonb, int, int, boolean, uuid) to service_role;

-- Directions to a store cost a call to the map provider, so each signed-in shopper gets a budget.
-- The store's route endpoint calls this as the shopper before asking for a route; guests can't.
create function public.store_route_quota() returns void
language plpgsql security definer set search_path = '' as $$
begin
  if (select auth.uid()) is null or coalesce(((select auth.jwt()) ->> 'is_anonymous')::boolean, true) then
    raise exception 'Sign in to see directions' using errcode = 'PT403';
  end if;
  perform private.rate_limit('store_route:' || (select auth.uid())::text, 40, interval '10 minutes');
end $$;

revoke execute on function public.store_route_quota() from public, anon;
grant execute on function public.store_route_quota() to authenticated;
