-- The minimum order (R500, the client at the meeting). Until they answer C15 it uses the strictest
-- reading: every order, courier or collection, on the goods total including VAT before delivery.
-- The owner can change it in the admin's settings; 0 means no minimum.

alter table public.shop_settings
  add column min_order_cents int not null default 50000 check (min_order_cents between 0 and 1000000);
comment on column public.shop_settings.min_order_cents is
  'Smallest goods total (incl. VAT, before delivery) an order may have. 0 = no minimum.';

-- The backstop: whatever creates an order, the database refuses one under the minimum. The store
-- checks first so the shopper gets a friendly message; this is the rule that can't be skipped.
create function private.orders_min_order() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  floor_cents int;
begin
  select min_order_cents into floor_cents from public.shop_settings;
  if new.subtotal_cents < coalesce(floor_cents, 0) then
    raise exception 'Orders start at R%', to_char(floor_cents / 100.0, 'FM999990.00') using errcode = 'PT422';
  end if;
  return new;
end $$;
revoke execute on function private.orders_min_order() from public, anon, authenticated;

create trigger orders_min_order before insert on public.orders
  for each row execute function private.orders_min_order();
