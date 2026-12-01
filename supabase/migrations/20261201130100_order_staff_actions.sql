-- Staff actions on orders. Separate migration: new enum values must be committed before use.

-- The next step for an order, or null if it's at the end (or can't move).
create function private.order_next_status(p_fulfilment text, p_status public.order_status)
returns public.order_status
language sql immutable set search_path = '' as $$
  select case
    when p_fulfilment = 'courier' then
      case p_status
        when 'paid' then 'packed'::public.order_status
        when 'packed' then 'shipped'::public.order_status
        when 'shipped' then 'out_for_delivery'::public.order_status
        when 'out_for_delivery' then 'delivered'::public.order_status
      end
    else
      case p_status
        when 'paid' then 'packed'::public.order_status
        when 'packed' then 'ready'::public.order_status
        when 'ready' then 'collected'::public.order_status
      end
  end
$$;

-- Move an order to its next step. Needs an MFA-verified order handler. p_expected guards against
-- two staff members pressing the button at once: it must match the status they were looking at.
create function public.order_advance(p_order uuid, p_expected public.order_status, p_note text default null)
returns public.order_status
language plpgsql security definer set search_path = '' as $$
declare
  o public.orders;
  next_status public.order_status;
begin
  if not private.staff_can('{order_handler}') then
    raise exception 'Order updates need an MFA-verified order handler' using errcode = 'PT403';
  end if;
  select * into o from public.orders where id = p_order for update;
  if not found then
    raise exception 'No such order' using errcode = 'PT404';
  end if;
  if o.status <> p_expected then
    raise exception 'Someone else updated this order. Reload to see where it is.' using errcode = 'PT409';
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
  return next_status;
end $$;

-- Cancel an unpaid order and give its stock back. Paid orders need the refund flow instead.
create function public.order_cancel_unpaid(p_order uuid, p_reason text)
returns public.order_status
language plpgsql security definer set search_path = '' as $$
declare
  o public.orders;
begin
  if not private.staff_can('{order_handler}') then
    raise exception 'Order updates need an MFA-verified order handler' using errcode = 'PT403';
  end if;
  if p_reason is null or char_length(trim(p_reason)) < 3 then
    raise exception 'Say why the order is being cancelled' using errcode = 'PT422';
  end if;
  select * into o from public.orders where id = p_order for update;
  if not found then
    raise exception 'No such order' using errcode = 'PT404';
  end if;
  if o.status <> 'awaiting_payment' then
    raise exception 'Only unpaid orders can be cancelled here' using errcode = 'PT409';
  end if;

  delete from public.stock_holds where order_id = p_order;
  update public.orders set status = 'cancelled' where id = p_order;
  insert into public.order_events (order_id, kind, status, note, actor)
  values (p_order, 'cancelled', 'cancelled', trim(p_reason), (select auth.uid()));
  perform private.audit_event('order_cancel', 'orders', o.number, jsonb_build_object('reason', p_reason));
  return 'cancelled';
end $$;

revoke execute on function public.order_advance(uuid, public.order_status, text) from public;
revoke execute on function public.order_cancel_unpaid(uuid, text) from public;
grant execute on function public.order_advance(uuid, public.order_status, text) to authenticated;
grant execute on function public.order_cancel_unpaid(uuid, text) to authenticated;
