-- Empty the caller's bag and release every hold in it at once.
-- (The mock checkout uses this until real orders convert holds into sales.)
create function public.bag_clear() returns jsonb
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
  delete from public.stock_holds where cart_id = cart and kind = 'bag';
  delete from public.cart_lines where cart_id = cart;
  update public.carts set holds_expire_at = null, updated_at = now() where id = cart;
  return private.bag_snapshot(cart) || jsonb_build_object('notices', '[]'::jsonb);
end $$;
revoke execute on function public.bag_clear() from public;
grant execute on function public.bag_clear() to authenticated;
