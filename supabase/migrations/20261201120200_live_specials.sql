-- Which products' specials are live right now, decided by the database clock (one source of
-- truth for time, and no clock reads while the store prerenders pages).
create function public.live_special_product_ids() returns setof uuid
language sql stable security invoker set search_path = '' as $$
  select id from public.products
  where special_price_cents is not null
    and (special_starts_at is null or special_starts_at <= now())
    and (special_ends_at is null or special_ends_at > now())
$$;
revoke execute on function public.live_special_product_ids() from public;
grant execute on function public.live_special_product_ids() to anon, authenticated;
