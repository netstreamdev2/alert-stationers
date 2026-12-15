-- Shortfalls: items paid for that can't be packed. Stock counts are never perfect (an in-store sale
-- not yet recorded, a miscount, a breakage), so packing has to be ready for an empty shelf.
--
-- Decided 2026-12-14:
--   1. The box is held. Nothing ships until every missing item is settled, so there's one parcel.
--   2. The customer chooses, per item: a staff-suggested alternative, waiting for stock, or a refund.
--      Never "contact us to sort it out".
--   3. No answer within 24 hours means a refund, so no order gets stuck.
--   4. An alternative never costs the customer more. If it's cheaper, the difference is refunded.
--
-- Refunds are recorded as 'refund_due' order events (the admin's Payments page lists them) until
-- PayFast refunds are made from the admin.

create table public.order_shortfalls (
  id bigint generated always as identity primary key,
  order_id uuid not null,
  position int not null,
  foreign key (order_id, position) references public.order_lines (order_id, position) on delete cascade,
  variant_id uuid not null references public.variants (id) on delete restrict,
  -- Units missing in all: those short when the payment landed plus those not on the shelf.
  qty int not null check (qty between 1 and 999),
  -- Of those, the ones staff couldn't find on the shelf. Stock was corrected for these.
  shelf_qty int not null default 0 check (shelf_qty between 0 and qty),
  unit_price_cents int not null check (unit_price_cents >= 0),
  reported_by uuid default auth.uid(),
  reported_at timestamptz not null default now(),
  decide_by timestamptz not null,
  -- A staff suggestion, copied so the customer sees what they were offered even if it changes later.
  alternative_variant_id uuid references public.variants (id) on delete restrict,
  alternative_name text check (char_length(alternative_name) between 1 and 220),
  alternative_unit_cents int check (alternative_unit_cents > 0),
  alternative_image text check (alternative_image ~ '^/[A-Za-z0-9][A-Za-z0-9/_.-]*$' and alternative_image !~ '\.\.'),
  choice text check (choice in ('alternative', 'wait', 'refund')),
  chosen_by text check (chosen_by in ('customer', 'staff', 'auto')),
  chosen_at timestamptz,
  refund_cents int not null default 0 check (refund_cents >= 0),
  -- Settled: refunded, or the alternative or restocked item is committed to the box.
  resolved_at timestamptz,
  unique (order_id, position),
  check ((choice is null) = (chosen_at is null) and (choice is null) = (chosen_by is null)),
  check (choice is distinct from 'alternative' or alternative_variant_id is not null),
  check ((alternative_variant_id is null) = (alternative_name is null) and (alternative_name is null) = (alternative_unit_cents is null))
);
create index order_shortfalls_open on public.order_shortfalls (decide_by) where resolved_at is null;
create trigger order_shortfalls_audit after insert or update or delete on public.order_shortfalls
  for each row execute function private.audit_row('id');

alter table public.order_shortfalls enable row level security;
grant select on public.order_shortfalls to authenticated;
-- Customers see their own; order handlers see all. Every change goes through the functions below.
create policy order_shortfalls_read on public.order_shortfalls for select to authenticated
  using (
    exists (select 1 from public.orders o where o.id = order_id and o.user_id = (select auth.uid()) and private.is_account())
    or private.staff_can('{order_handler}')
  );

-- ─── Helpers ─────────────────────────────────────────────────────────────────────────────────
create function private.rand(p_cents int) returns text
language sql immutable set search_path = '' as $$
  select 'R' || (p_cents / 100)::text || '.' || lpad((p_cents % 100)::text, 2, '0')
$$;

-- A refund owed, written where staff look for them (Payments → Refunds due).
create function private.shortfall_refund_due(p_order uuid, p_cents int, p_note text) returns void
language sql security definer set search_path = '' as $$
  insert into public.order_events (order_id, kind, status, note, actor)
  select p_order, 'refund_due', o.status, left(p_note, 500), (select auth.uid())
  from public.orders o where o.id = p_order and p_cents > 0
$$;

-- When every unit has been refunded there is nothing to send: the order closes, and the delivery
-- fee is refunded too.
create function private.close_if_nothing_left(p_order uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  o public.orders;
  units int;
  refunded int;
begin
  select * into o from public.orders where id = p_order;
  if o.status <> 'paid' then
    return;
  end if;
  select coalesce(sum(qty), 0) into units from public.order_lines where order_id = p_order;
  select coalesce(sum(qty), 0) into refunded from public.order_shortfalls where order_id = p_order and choice = 'refund';
  if units = 0 or refunded < units then
    return;
  end if;
  update public.orders set status = 'cancelled' where id = p_order;
  insert into public.order_events (order_id, kind, status, note, actor)
  values (p_order, 'cancelled', 'cancelled', 'Nothing left to send: every item was refunded.', (select auth.uid()));
  if o.delivery_cents > 0 then
    perform private.shortfall_refund_due(p_order, o.delivery_cents,
      format('%s refund due: the delivery fee (nothing was sent)', private.rand(o.delivery_cents)));
  end if;
end $$;

-- No answer by the deadline means a refund. Run lazily (whenever the order is looked at or acted on),
-- like expired bag holds, so it needs no scheduler.
create function private.settle_shortfalls(p_order uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  s record;
  touched uuid[] := '{}';
begin
  for s in
    select f.*, l.name
    from public.order_shortfalls f
    join public.order_lines l on l.order_id = f.order_id and l.position = f.position
    where f.choice is null and f.decide_by <= now() and (p_order is null or f.order_id = p_order)
    order by f.id
    limit 500
    for update of f
  loop
    update public.order_shortfalls
    set choice = 'refund', chosen_by = 'auto', chosen_at = now(), refund_cents = s.qty * s.unit_price_cents, resolved_at = now()
    where id = s.id;
    perform private.shortfall_refund_due(s.order_id, s.qty * s.unit_price_cents,
      format('%s refund due: %s × %s (no choice within 24 hours)', private.rand(s.qty * s.unit_price_cents), s.qty, s.name));
    touched := touched || s.order_id;
  end loop;
  for s in select distinct unnest(touched) as id loop
    perform private.close_if_nothing_left(s.id);
    update public.orders set updated_at = now() where id = s.id;
  end loop;
end $$;

-- ─── Packing finds items missing ─────────────────────────────────────────────────────────────
-- p_lines: [{ "position": 0, "missing": 1, "alternative": "<variant uuid>" | null }]
-- Lines already short when the payment landed are included by themselves. The shelf is corrected
-- (an 'adjust' movement), since the records said the units were there.
create function public.order_report_shortfall(p_order uuid, p_lines jsonb)
returns int
language plpgsql security definer set search_path = '' as $$
declare
  o public.orders;
  l record;
  item jsonb;
  missing int;
  alt uuid;
  alt_id uuid;
  alt_cents int;
  alt_image text;
  alt_name text;
  total int;
  reported int := 0;
  summary text[] := '{}';
begin
  if not private.staff_can('{order_handler}') then
    raise exception 'Packing needs an MFA-verified order handler' using errcode = 'PT403';
  end if;
  if jsonb_typeof(p_lines) is distinct from 'array' or jsonb_array_length(p_lines) > 200 then
    raise exception 'Send a list of lines' using errcode = 'PT422';
  end if;
  select * into o from public.orders where id = p_order for update;
  if not found then
    raise exception 'No such order' using errcode = 'PT404';
  end if;
  if o.status <> 'paid' then
    raise exception 'Only orders being packed can report missing items' using errcode = 'PT409';
  end if;

  for l in select * from public.order_lines where order_id = p_order order by position loop
    item := (select e from jsonb_array_elements(p_lines) e where (e ->> 'position')::int = l.position limit 1);
    missing := coalesce((item ->> 'missing')::int, 0);
    if missing < 0 or missing > l.qty - l.short_qty then
      raise exception 'Line % can''t be missing % units', l.position, missing using errcode = 'PT422';
    end if;
    total := missing + l.short_qty;
    if total = 0 then
      continue;
    end if;
    if exists (select 1 from public.order_shortfalls where order_id = p_order and position = l.position) then
      if missing > 0 then
        raise exception 'Line % is already reported', l.position using errcode = 'PT409';
      end if;
      continue;
    end if;

    alt := nullif(item ->> 'alternative', '')::uuid;
    alt_id := null;
    alt_cents := null;
    alt_image := null;
    alt_name := null;
    if alt is not null then
      if alt = l.variant_id then
        raise exception 'The alternative must be a different item' using errcode = 'PT422';
      end if;
      select v.id, coalesce(v.price_cents, p.price_cents) as cents, coalesce(v.image, p.image) as image,
             p.name || coalesce(' · ' || v.option_label, '') as name
      into alt_id, alt_cents, alt_image, alt_name
      from public.variants v join public.products p on p.id = v.product_id
      where v.id = alt and v.active and p.status = 'active';
      if alt_id is null then
        raise exception 'That alternative isn''t on sale' using errcode = 'PT422';
      end if;
    end if;

    insert into public.order_shortfalls
      (order_id, position, variant_id, qty, shelf_qty, unit_price_cents, decide_by,
       alternative_variant_id, alternative_name, alternative_unit_cents, alternative_image)
    values
      (p_order, l.position, l.variant_id, total, missing, l.unit_price_cents, now() + interval '24 hours',
       alt_id, left(alt_name, 220), alt_cents, alt_image);

    if missing > 0 then
      insert into public.stock_movements (variant_id, location_id, kind, qty, reference, note, actor)
      values (l.variant_id, private.online_location(), 'adjust', -missing, o.number, 'Not on the shelf when packing', (select auth.uid()));
    end if;
    reported := reported + 1;
    summary := summary || format('%s × %s', total, l.name);
  end loop;

  if reported = 0 then
    raise exception 'Nothing is missing' using errcode = 'PT422';
  end if;
  insert into public.order_events (order_id, kind, status, note, actor)
  values (p_order, 'shortfall', o.status,
    left('Missing at packing: ' || array_to_string(summary, ', ') || '. The customer has 24 hours to choose.', 500), (select auth.uid()));
  update public.orders set updated_at = now() where id = p_order;
  return reported;
end $$;

-- ─── The choice ──────────────────────────────────────────────────────────────────────────────
-- The customer (their own order, signed in) or an order handler (say, on the phone with them).
-- A customer may move from 'wait' to a refund or the alternative; other choices are final for
-- them. Staff may change anything while the box is still being packed.
create function public.order_choose_shortfall(p_shortfall bigint, p_choice text)
returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  s public.order_shortfalls;
  o public.orders;
  line_name text;
  staff boolean := private.staff_can('{order_handler}');
  available int;
  refund int := 0;
begin
  if p_choice not in ('alternative', 'wait', 'refund') then
    raise exception 'Choose an alternative, wait, or a refund' using errcode = 'PT422';
  end if;
  select * into s from public.order_shortfalls where id = p_shortfall;
  if not found then
    raise exception 'No such item' using errcode = 'PT404';
  end if;
  select * into o from public.orders where id = s.order_id for update;
  if not staff and not (o.user_id = (select auth.uid()) and private.is_account()) then
    raise exception 'No such item' using errcode = 'PT404';
  end if;

  perform private.settle_shortfalls(s.order_id);
  select * into s from public.order_shortfalls where id = p_shortfall for update;
  select status into o.status from public.orders where id = s.order_id;
  if o.status <> 'paid' then
    raise exception 'This order has moved on, so this can''t change now' using errcode = 'PT409';
  end if;
  if s.choice = p_choice then
    return jsonb_build_object('choice', s.choice, 'refund_cents', s.refund_cents);
  end if;
  if s.choice is not null and not staff and s.choice <> 'wait' then
    raise exception 'That choice is already made' using errcode = 'PT409';
  end if;
  if s.choice = 'refund' and s.chosen_by <> 'staff' and not staff then
    raise exception 'That item is already being refunded' using errcode = 'PT409';
  end if;
  select name into line_name from public.order_lines where order_id = s.order_id and position = s.position;

  -- Undo what the previous choice committed.
  if s.choice = 'alternative' then
    insert into public.stock_movements (variant_id, location_id, kind, qty, reference, note, actor)
    values (s.alternative_variant_id, private.online_location(), 'adjust', s.qty, o.number, 'Alternative not sent after all', (select auth.uid()));
  end if;
  if s.choice = 'refund' and s.refund_cents > 0 then
    raise exception 'A refund already owed can''t be taken back here' using errcode = 'PT409';
  end if;

  if p_choice = 'alternative' then
    if s.alternative_variant_id is null then
      raise exception 'No alternative was offered for this item' using errcode = 'PT422';
    end if;
    select a.available into available from public.get_availability(array[s.alternative_variant_id]) a;
    if coalesce(available, 0) < s.qty then
      raise exception 'Sorry, the alternative has just sold out. Choose to wait or a refund.' using errcode = 'PT409';
    end if;
    insert into public.stock_movements (variant_id, location_id, kind, qty, reference, note, actor)
    values (s.alternative_variant_id, private.online_location(), 'sale', -s.qty, o.number, left('Alternative for ' || line_name, 500), null);
    refund := greatest(0, s.qty * (s.unit_price_cents - s.alternative_unit_cents));
  elsif p_choice = 'refund' then
    refund := s.qty * s.unit_price_cents;
  end if;

  update public.order_shortfalls
  set choice = p_choice, chosen_by = case when staff and o.user_id <> (select auth.uid()) then 'staff' else 'customer' end,
      chosen_at = now(), refund_cents = refund,
      resolved_at = case when p_choice = 'wait' then null else now() end
  where id = s.id;

  insert into public.order_events (order_id, kind, status, note, actor)
  values (s.order_id, 'shortfall', 'paid', left(format('%s for %s × %s',
    case p_choice when 'alternative' then 'Alternative chosen (' || s.alternative_name || ')' when 'wait' then 'Waiting for stock' else 'Refund chosen' end,
    s.qty, line_name), 500), (select auth.uid()));
  if refund > 0 then
    perform private.shortfall_refund_due(s.order_id, refund, format('%s refund due: %s × %s (%s)', private.rand(refund), s.qty, line_name,
      case when p_choice = 'alternative' then 'the alternative costs less' else 'not available' end));
  end if;
  perform private.close_if_nothing_left(s.order_id);
  update public.orders set updated_at = now() where id = s.order_id;
  return jsonb_build_object('choice', p_choice, 'refund_cents', refund);
end $$;

-- A waited-for item is back: staff put it in the box, and it's sold from stock now.
create function public.order_shortfall_restocked(p_shortfall bigint)
returns void
language plpgsql security definer set search_path = '' as $$
declare
  s public.order_shortfalls;
  o public.orders;
  available int;
  line_name text;
begin
  if not private.staff_can('{order_handler}') then
    raise exception 'Packing needs an MFA-verified order handler' using errcode = 'PT403';
  end if;
  select * into s from public.order_shortfalls where id = p_shortfall for update;
  if not found or s.choice is distinct from 'wait' or s.resolved_at is not null then
    raise exception 'This item isn''t waiting for stock' using errcode = 'PT409';
  end if;
  select * into o from public.orders where id = s.order_id for update;
  if o.status <> 'paid' then
    raise exception 'This order has moved on' using errcode = 'PT409';
  end if;
  select a.available into available from public.get_availability(array[s.variant_id]) a;
  if coalesce(available, 0) < s.qty then
    raise exception 'Not enough in stock yet. Record the delivery on the Stock page first.' using errcode = 'PT409';
  end if;
  select name into line_name from public.order_lines where order_id = s.order_id and position = s.position;
  insert into public.stock_movements (variant_id, location_id, kind, qty, reference, note, actor)
  values (s.variant_id, private.online_location(), 'sale', -s.qty, o.number, 'Back in stock for a waiting order', null);
  update public.order_shortfalls set resolved_at = now() where id = s.id;
  insert into public.order_events (order_id, kind, status, note, actor)
  values (s.order_id, 'shortfall', 'paid', left(format('Back in stock: %s × %s goes in the box', s.qty, line_name), 500), (select auth.uid()));
  update public.orders set updated_at = now() where id = s.order_id;
end $$;

-- Pages call this before showing an order, so a passed deadline is settled first. Null: every
-- order (order handlers only).
create function public.order_settle_shortfalls(p_order uuid default null)
returns void
language plpgsql security definer set search_path = '' as $$
begin
  if p_order is null then
    if not private.staff_can('{order_handler}') then
      raise exception 'Order handlers only' using errcode = 'PT403';
    end if;
  elsif not private.staff_can('{order_handler}')
    and not exists (select 1 from public.orders o where o.id = p_order and o.user_id = (select auth.uid()) and private.is_account()) then
    return;
  end if;
  perform private.settle_shortfalls(p_order);
end $$;

-- ─── Packing can't finish while anything is unsettled ────────────────────────────────────────
create or replace function public.order_advance(p_order uuid, p_expected public.order_status, p_note text default null)
returns public.order_status
language plpgsql security definer set search_path = '' as $$
declare
  o public.orders;
  next_status public.order_status;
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

revoke execute on function private.rand(int), private.shortfall_refund_due(uuid, int, text), private.close_if_nothing_left(uuid),
  private.settle_shortfalls(uuid) from public, anon, authenticated;
revoke execute on function public.order_report_shortfall(uuid, jsonb), public.order_choose_shortfall(bigint, text),
  public.order_shortfall_restocked(bigint), public.order_settle_shortfalls(uuid) from public, anon;
grant execute on function public.order_report_shortfall(uuid, jsonb), public.order_choose_shortfall(bigint, text),
  public.order_shortfall_restocked(bigint), public.order_settle_shortfalls(uuid) to authenticated;
