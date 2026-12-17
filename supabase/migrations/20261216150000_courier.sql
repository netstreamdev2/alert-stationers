-- Courier deliveries (The Courier Guy, through ShipLogic). The store's server is the only thing that
-- talks to the courier: it books a packed order, then re-reads the courier's tracking and records
-- it here. Staff start a booking (MFA-verified order handlers); the courier's answers are recorded
-- by the server alone (service role), and they move the order forward, never back.
--
-- Which store courier orders leave from is client question C4, so it's an owner setting with no
-- default: until it's set, booking says so.

alter table public.shop_settings add column courier_from_location_id uuid references public.locations (id);
comment on column public.shop_settings.courier_from_location_id is 'The store courier orders are collected from (C4).';

create type public.shipment_status as enum
  ('booking', 'booked', 'collected', 'in_transit', 'out_for_delivery', 'delivered', 'failed', 'cancelled');

create table public.shipments (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references public.orders (id),
  -- Set when the courier accepts the booking.
  provider text check (provider in ('mock', 'shiplogic')),
  -- The courier's own id for the shipment, and the reference shoppers track it by.
  provider_ref text check (char_length(provider_ref) <= 100),
  tracking_ref text check (char_length(tracking_ref) <= 100),
  service text check (char_length(service) <= 80),
  status public.shipment_status not null default 'booking',
  from_location_id uuid not null references public.locations (id),
  parcels jsonb not null default '[]' check (jsonb_typeof(parcels) = 'array'),
  problem text check (char_length(problem) <= 300),
  booked_by uuid references auth.users (id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  -- When the server last asked the courier where it is.
  checked_at timestamptz,
  unique (provider, provider_ref)
);
-- One live shipment per order: a second "Book courier" can't book the parcel twice.
create unique index shipments_one_live on public.shipments (order_id) where status not in ('failed', 'cancelled');
create index shipments_to_check on public.shipments (checked_at nulls first)
  where status in ('booked', 'collected', 'in_transit', 'out_for_delivery');
create trigger shipments_touch before update on public.shipments
  for each row execute function private.touch_updated_at();

-- What the courier said, once each.
create table public.shipment_events (
  id bigint generated always as identity primary key,
  shipment_id uuid not null references public.shipments (id) on delete cascade,
  at timestamptz not null,
  status public.shipment_status not null,
  description text not null check (char_length(description) between 1 and 200),
  location text check (char_length(location) <= 100),
  unique (shipment_id, at, status)
);
create index shipment_events_shipment on public.shipment_events (shipment_id, at);
create trigger shipment_events_append_only before update or delete on public.shipment_events
  for each row execute function private.forbid_change();

-- Order handlers see every shipment; a shopper sees their own order's.
alter table public.shipments enable row level security;
alter table public.shipment_events enable row level security;
grant select on public.shipments, public.shipment_events to authenticated;
create policy shipments_read on public.shipments for select to authenticated using (
  private.staff_can('{order_handler}')
  or exists (select 1 from public.orders o where o.id = order_id and o.user_id = (select auth.uid()))
);
create policy shipment_events_read on public.shipment_events for select to authenticated using (
  exists (select 1 from public.shipments s where s.id = shipment_id)
);

-- Status order, for "forward only".
create function private.shipment_rank(s public.shipment_status) returns int
language sql immutable set search_path = '' as $$
  select case s
    when 'booking' then 0 when 'booked' then 1 when 'collected' then 2 when 'in_transit' then 3
    when 'out_for_delivery' then 4 when 'delivered' then 5 else 6 end
$$;

-- A staff member starts a booking. Claims the order's one live shipment (so two presses can't book
-- twice) and returns what the server needs to book it: the address, contact, goods and the store.
create function public.shipment_begin(p_order uuid) returns jsonb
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
    )
  );
end $$;

-- The server, after the courier accepted the booking.
create function public.shipment_booked(p_shipment uuid, p_provider text, p_provider_ref text, p_tracking_ref text,
                                       p_service text, p_parcels jsonb) returns void
language plpgsql security definer set search_path = '' as $$
begin
  update public.shipments
  set status = 'booked', provider = p_provider, provider_ref = p_provider_ref, tracking_ref = p_tracking_ref,
      service = p_service, parcels = p_parcels, checked_at = now()
  where id = p_shipment and status = 'booking';
  if not found then
    raise exception 'No booking in progress' using errcode = 'PT409';
  end if;
  insert into public.shipment_events (shipment_id, at, status, description)
  values (p_shipment, now(), 'booked', 'Booked with the courier');
end $$;

-- The server, when the courier refused the booking (or couldn't be reached).
create function public.shipment_failed(p_shipment uuid, p_problem text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  update public.shipments set status = 'failed', problem = left(p_problem, 300)
  where id = p_shipment and status = 'booking';
end $$;

-- The server, with what the courier says now (re-read from the courier, never taken from a
-- webhook's body). Events are kept once each; the status and the order only move forward.
create function public.shipment_track(p_shipment uuid, p_status public.shipment_status, p_events jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  s public.shipments;
  o public.orders;
  target public.order_status;
  step public.order_status;
  moved public.order_status[] := '{}';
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

  update public.shipments
  set checked_at = now(),
      status = case when private.shipment_rank(p_status) > private.shipment_rank(s.status) and p_status <> 'failed'
                    then p_status else s.status end,
      problem = case when p_status = 'failed' then 'The courier reports a problem with this delivery.' else problem end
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

revoke execute on function private.shipment_rank(public.shipment_status) from public, anon, authenticated;
revoke execute on function public.shipment_begin(uuid) from public, anon;
grant execute on function public.shipment_begin(uuid) to authenticated;
revoke execute on function public.shipment_booked(uuid, text, text, text, text, jsonb), public.shipment_failed(uuid, text),
  public.shipment_track(uuid, public.shipment_status, jsonb) from public, anon, authenticated;
grant execute on function public.shipment_booked(uuid, text, text, text, text, jsonb), public.shipment_failed(uuid, text),
  public.shipment_track(uuid, public.shipment_status, jsonb) to service_role;

alter publication supabase_realtime add table public.shipments;
