-- What the tracking page needs from the courier: when the parcel should arrive, and the hubs it
-- travels between. And a limit on how often we ask: while a shopper watches their parcel, the
-- store asks the courier for them, at most once every couple of minutes however many are watching.

alter table public.shipments
  -- The courier's delivery window. It can change on the way; the latest answer wins.
  add column eta_from timestamptz,
  add column eta_to timestamptz,
  -- The courier's own short names for its hubs ("DBN", "JNB").
  add column from_hub text check (char_length(from_hub) <= 20),
  add column to_hub text check (char_length(to_hub) <= 20),
  add constraint shipments_eta check (eta_from is null or eta_to is null or eta_from <= eta_to);

-- When the store last asked about a parcel, answered or not. Kept apart from shipments (whose
-- checked_at is the last answer) so asking alone never wakes every open order page.
create table private.shipment_asks (
  shipment_id uuid primary key references public.shipments (id) on delete cascade,
  asked_at timestamptz not null default now()
);

-- True for one caller per parcel per p_seconds: that one asks the courier, the rest read our copy.
create function public.shipment_claim_ask(p_shipment uuid, p_seconds int) returns boolean
language plpgsql security definer set search_path = '' as $$
begin
  if p_seconds is null or p_seconds < 30 or p_seconds > 86400 then
    raise exception 'Ask between 30 seconds and a day apart' using errcode = 'PT422';
  end if;
  insert into private.shipment_asks as a (shipment_id, asked_at) values (p_shipment, now())
  on conflict (shipment_id) do update set asked_at = now()
    where a.asked_at <= now() - make_interval(secs => p_seconds);
  return found;
end $$;
revoke execute on function public.shipment_claim_ask(uuid, int) from public, anon, authenticated;
grant execute on function public.shipment_claim_ask(uuid, int) to service_role;

-- The courier's answer, now with its details: {etaFrom, etaTo, fromHub, toHub}. A detail the courier
-- leaves out keeps its last value.
drop function public.shipment_track(uuid, public.shipment_status, jsonb);
create function public.shipment_track(p_shipment uuid, p_status public.shipment_status, p_events jsonb, p_details jsonb default '{}')
returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  s public.shipments;
  o public.orders;
  target public.order_status;
  step public.order_status;
  moved public.order_status[] := '{}';
  new_from timestamptz := (p_details ->> 'etaFrom')::timestamptz;
  new_to timestamptz := (p_details ->> 'etaTo')::timestamptz;
begin
  select * into s from public.shipments where id = p_shipment for update;
  if not found or s.status in ('booking', 'failed', 'cancelled') then
    raise exception 'No live shipment' using errcode = 'PT404';
  end if;

  insert into public.shipment_events (shipment_id, at, status, description, location)
  select p_shipment, (e ->> 'at')::timestamptz, (e ->> 'status')::public.shipment_status,
         left(coalesce(nullif(trim(e ->> 'description'), ''), 'Update from the courier'), 200),
         left(nullif(trim(e ->> 'location'), ''), 100)
  from jsonb_array_elements(coalesce(p_events, '[]')) e
  on conflict (shipment_id, at, status) do nothing;

  -- The window is one answer: both ends or neither, and never back to front.
  if new_from is null or new_to is null or new_from > new_to then
    new_from := s.eta_from;
    new_to := s.eta_to;
  end if;

  update public.shipments
  set checked_at = now(),
      status = case when private.shipment_rank(p_status) > private.shipment_rank(s.status) and p_status <> 'failed'
                    then p_status else s.status end,
      -- Cleared once the parcel is moving again.
      problem = case when p_status = 'failed' then 'The courier reports a problem with this delivery.' end,
      eta_from = new_from,
      eta_to = new_to,
      from_hub = coalesce(left(nullif(trim(p_details ->> 'fromHub'), ''), 20), s.from_hub),
      to_hub = coalesce(left(nullif(trim(p_details ->> 'toHub'), ''), 20), s.to_hub)
  where id = p_shipment;

  -- The order follows the parcel: with the courier, out for delivery, delivered.
  target := case p_status
    when 'collected' then 'shipped' when 'in_transit' then 'shipped'
    when 'out_for_delivery' then 'out_for_delivery' when 'delivered' then 'delivered' end;
  if target is not null then
    select * into o from public.orders where id = s.order_id for update;
    while o.status in ('packed', 'shipped', 'out_for_delivery')
      and (case o.status when 'packed' then 1 when 'shipped' then 2 else 3 end)
        < (case target when 'shipped' then 2 when 'out_for_delivery' then 3 else 4 end) loop
      step := private.order_next_status('courier', o.status);
      update public.orders set status = step where id = o.id returning * into o;
      insert into public.order_events (order_id, kind, status, note)
      values (o.id, 'status', step, 'Update from The Courier Guy');
      moved := moved || step;
    end loop;
  end if;

  return jsonb_build_object('status', (select status from public.shipments where id = p_shipment), 'orderMoved', to_jsonb(moved));
end $$;
revoke execute on function public.shipment_track(uuid, public.shipment_status, jsonb, jsonb) from public, anon, authenticated;
grant execute on function public.shipment_track(uuid, public.shipment_status, jsonb, jsonb) to service_role;
