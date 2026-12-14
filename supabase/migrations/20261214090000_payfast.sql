-- PayFast (decided 2026-12-13: the only payment provider).
-- 1. Orders can be paid through PayFast, which offers the shopper its own list of methods.
-- 2. Every PayFast notification is kept, accepted or not, so each payment can be traced.
-- 3. Money that reaches an order that can't take it (cancelled, or already paid by another
--    transaction) is flagged 'refund_due', so staff refund it instead of nobody noticing.

alter table public.orders drop constraint orders_payment_method_check;
alter table public.orders add constraint orders_payment_method_check
  check (payment_method in ('card', 'eft', 'payfast'));

alter table public.order_events drop constraint order_events_kind_check;
alter table public.order_events add constraint order_events_kind_check
  check (kind in ('created', 'payment_failed', 'paid', 'shortfall', 'amount_mismatch', 'status', 'expired', 'cancelled', 'refund_due'));

-- ─── Every notification we received ──────────────────────────────────────────────────────────
-- Written only by the store's server (service role). No names, emails or phone numbers.
create table public.payment_notifications (
  id bigint generated always as identity primary key,
  provider text not null check (provider in ('payfast')),
  received_at timestamptz not null default now(),
  source_ip inet,
  -- recorded: verified and passed to order_record_payment. rejected: failed a check.
  -- failed: verified, but we couldn't record it (the provider retries).
  verdict text not null check (verdict in ('recorded', 'rejected', 'failed')),
  reason text check (char_length(reason) <= 200),
  -- As the provider sent them; not foreign keys, because a rejected notification may name nothing real.
  order_ref text check (char_length(order_ref) <= 100),
  provider_ref text check (char_length(provider_ref) <= 120),
  fields jsonb not null default '{}'::jsonb check (jsonb_typeof(fields) = 'object' and pg_column_size(fields) < 16384)
);
create index payment_notifications_order on public.payment_notifications (order_ref, received_at desc);
create index payment_notifications_received on public.payment_notifications (received_at desc);
create trigger payment_notifications_append_only before update or delete on public.payment_notifications
  for each row execute function private.forbid_change();

alter table public.payment_notifications enable row level security;
grant select on public.payment_notifications to authenticated;
grant insert on public.payment_notifications to service_role;
create policy payment_notifications_staff_read on public.payment_notifications for select to authenticated
  using (private.staff_can('{order_handler}'));

-- ─── Recording a payment: now flags money an order can't take ────────────────────────────────
create or replace function public.order_record_payment(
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
    -- Real money for an order that can't take it: a second payment, or a payment after staff
    -- cancelled. Nothing changes on the order; staff see it and refund it.
    insert into public.order_events (order_id, kind, status, note)
    values (p_order, 'refund_due', o.status,
            format('%s payment %s of %s arrived while the order was %s. Refund it.', p_provider, p_provider_ref, p_amount_cents, o.status));
    return jsonb_build_object('status', o.status, 'refund_due', true);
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


revoke execute on function public.order_record_payment(uuid, text, text, int, text) from public, anon, authenticated;
grant execute on function public.order_record_payment(uuid, text, text, int, text) to service_role;
