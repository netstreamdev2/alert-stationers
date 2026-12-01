-- order_create compared the priced lines with every shopper's bag lines (the full join wasn't
-- limited to this cart), so it refused every order. Compare with this cart only.
create or replace function public.order_create(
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
  full join (select * from public.cart_lines where cart_id = cart) cl on cl.variant_id = want.variant_id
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
