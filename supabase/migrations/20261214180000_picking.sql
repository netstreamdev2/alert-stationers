-- Picking, on the server. Until now the pick list's ticks lived in one browser, so a phone scanning
-- the shelf couldn't cross a line off on the admin, and "Mark packed" was only locked in the page.
-- Now every count lives here: the phone and the admin see the same list live, nothing can be counted
-- past what the order needs, and an order can't be marked packed until every line is counted.

-- ─── What each line needs ────────────────────────────────────────────────────────────────────
-- The ordered item: the quantity, less any units missing (reported, or short when the payment
-- landed), unless the customer waited and the stock came back. The alternative (when chosen): the
-- missing units. Mirrors the pick list on the admin and in the app.
create function private.pick_need(p_order uuid, p_position int, p_alternative boolean) returns int
language sql stable security definer set search_path = '' as $$
  select greatest(0, case
    when p_alternative then
      case when s.choice = 'alternative' and s.alternative_variant_id is not null then s.qty else 0 end
    when s.id is not null then
      case when s.choice = 'wait' and s.resolved_at is not null then l.qty else l.qty - s.qty end
    else l.qty - l.short_qty
  end)
  from public.order_lines l
  left join public.order_shortfalls s on s.order_id = l.order_id and s.position = l.position
  where l.order_id = p_order and l.position = p_position
$$;

create table public.order_picks (
  order_id uuid not null,
  position int not null,
  -- true: the alternative the customer chose for this line, not the ordered item.
  alternative boolean not null default false,
  qty int not null check (qty between 0 and 9999),
  updated_by uuid default auth.uid(),
  updated_at timestamptz not null default now(),
  primary key (order_id, position, alternative),
  foreign key (order_id, position) references public.order_lines (order_id, position) on delete cascade
);
create trigger order_picks_audit after insert or update or delete on public.order_picks
  for each row execute function private.audit_row('order_id,position,alternative');

alter table public.order_picks enable row level security;
grant select on public.order_picks to authenticated;
-- Order handlers only. Every change goes through the functions below.
create policy order_picks_read on public.order_picks for select to authenticated
  using (private.staff_can('{order_handler}'));
alter publication supabase_realtime add table public.order_picks;

-- The order being packed, locked so two pickers' scans count one after the other.
create function private.order_for_picking(p_order uuid) returns public.orders
language plpgsql security definer set search_path = '' as $$
declare
  o public.orders;
begin
  if not private.staff_can('{order_handler}') then
    raise exception 'Picking needs an MFA-verified order handler' using errcode = 'PT403';
  end if;
  select * into o from public.orders where id = p_order for update;
  if not found then
    raise exception 'No such order' using errcode = 'PT404';
  end if;
  if o.status <> 'paid' then
    raise exception 'This order isn''t waiting to be packed' using errcode = 'PT409';
  end if;
  return o;
end $$;

-- ─── Counting ────────────────────────────────────────────────────────────────────────────────
-- Sets a line's count (typed, or stepped with − and +). Never past what the line needs.
create function public.order_pick_set(p_order uuid, p_position int, p_alternative boolean, p_qty int)
returns int
language plpgsql security definer set search_path = '' as $$
declare
  need int;
begin
  perform private.order_for_picking(p_order);
  need := private.pick_need(p_order, p_position, p_alternative);
  if need is null then
    raise exception 'No such line' using errcode = 'PT404';
  end if;
  if p_qty is null or p_qty < 0 then
    raise exception 'Count can''t be below 0' using errcode = 'PT422';
  end if;
  if p_qty > need then
    raise exception 'Only % to pick', need using errcode = 'PT422';
  end if;
  insert into public.order_picks (order_id, position, alternative, qty)
  values (p_order, p_position, p_alternative, p_qty)
  on conflict (order_id, position, alternative)
  do update set qty = excluded.qty, updated_by = (select auth.uid()), updated_at = now()
  where public.order_picks.qty is distinct from excluded.qty;
  return p_qty;
end $$;

-- One scan (or a typed code): counts one unit of the line it matches, the barcode or the SKU.
-- Something not in the order, or one too many, is refused with words the picker can act on.
create function public.order_pick_scan(p_order uuid, p_code text)
returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  code text := upper(trim(coalesce(p_code, '')));
  r record;
  matched text;
  full_need int;
  picked int;
begin
  perform private.order_for_picking(p_order);
  if code = '' or char_length(code) > 64 then
    raise exception 'Scan or type a barcode or SKU' using errcode = 'PT422';
  end if;

  for r in
    select l.position, false as alternative, l.name, l.position as sort
    from public.order_lines l
    join public.variants v on v.id = l.variant_id
    where l.order_id = p_order and (upper(v.barcode) = code or upper(v.sku) = code or upper(l.sku) = code)
    union all
    select s.position, true, s.alternative_name, s.position
    from public.order_shortfalls s
    join public.variants v on v.id = s.alternative_variant_id
    where s.order_id = p_order and s.choice = 'alternative' and (upper(v.barcode) = code or upper(v.sku) = code)
    order by sort, alternative
  loop
    matched := coalesce(matched, r.name);
    full_need := private.pick_need(p_order, r.position, r.alternative);
    select coalesce(max(qty), 0) into picked
    from public.order_picks where order_id = p_order and position = r.position and alternative = r.alternative;
    if picked < full_need then
      insert into public.order_picks (order_id, position, alternative, qty)
      values (p_order, r.position, r.alternative, picked + 1)
      on conflict (order_id, position, alternative)
      do update set qty = excluded.qty, updated_by = (select auth.uid()), updated_at = now();
      return jsonb_build_object('position', r.position, 'alternative', r.alternative, 'name', r.name, 'qty', picked + 1, 'need', full_need);
    end if;
  end loop;

  if matched is null then
    raise exception 'Not in this order. Check the item.' using errcode = 'PT404';
  end if;
  raise exception 'All of % already picked. One too many?', matched using errcode = 'PT409';
end $$;

-- Start the pick again.
create function public.order_pick_reset(p_order uuid)
returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform private.order_for_picking(p_order);
  delete from public.order_picks where order_id = p_order;
end $$;

-- ─── Packed only when everything is counted ──────────────────────────────────────────────────
create function private.picking_left(p_order uuid) returns int
language sql stable security definer set search_path = '' as $$
  select count(*)::int
  from (
    select l.position, false as alternative from public.order_lines l where l.order_id = p_order
    union all
    select s.position, true from public.order_shortfalls s where s.order_id = p_order and s.choice = 'alternative'
  ) r
  left join public.order_picks p on p.order_id = p_order and p.position = r.position and p.alternative = r.alternative
  where coalesce(p.qty, 0) < private.pick_need(p_order, r.position, r.alternative)
$$;

create or replace function public.order_advance(p_order uuid, p_expected public.order_status, p_note text default null)
returns public.order_status
language plpgsql security definer set search_path = '' as $$
declare
  o public.orders;
  next_status public.order_status;
  left_to_pick int;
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
  if o.status = 'paid' and exists (
    select 1 from public.order_lines l
    where l.order_id = p_order and l.short_qty > 0
      and not exists (select 1 from public.order_shortfalls s where s.order_id = p_order and s.position = l.position)
  ) then
    raise exception 'Some items were short when the payment landed. Report them so the customer can choose.' using errcode = 'PT409';
  end if;
  if o.status = 'paid' then
    left_to_pick := private.picking_left(p_order);
    if left_to_pick > 0 then
      raise exception '% still to pick. Count every item into the box first.',
        case when left_to_pick = 1 then '1 line is' else left_to_pick || ' lines are' end using errcode = 'PT409';
    end if;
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

revoke execute on function private.pick_need(uuid, int, boolean), private.order_for_picking(uuid), private.picking_left(uuid)
  from public, anon, authenticated;
revoke execute on function public.order_pick_set(uuid, int, boolean, int), public.order_pick_scan(uuid, text),
  public.order_pick_reset(uuid) from public, anon;
grant execute on function public.order_pick_set(uuid, int, boolean, int), public.order_pick_scan(uuid, text),
  public.order_pick_reset(uuid) to authenticated;
