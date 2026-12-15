-- A picker who can't find an item says why: some units are missing (stock is corrected by just
-- those), or the shelf is empty (stock is corrected to nothing, so the store stops selling it). Both
-- are written to the stock log, the audit log (via order_shortfalls) and the order's history.

alter table public.order_shortfalls
  add column reason text not null default 'missing' check (reason in ('missing', 'out_of_stock'));

-- p_lines: [{ "position": 0, "missing": 1, "alternative": "<variant uuid>" | null, "reason": "missing" | "out_of_stock" }]
create or replace function public.order_report_shortfall(p_order uuid, p_lines jsonb)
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
  why text;
  left_on_shelf int;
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
    why := coalesce(item ->> 'reason', 'missing');
    if why not in ('missing', 'out_of_stock') then
      raise exception 'Say whether it''s missing or out of stock' using errcode = 'PT422';
    end if;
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
       alternative_variant_id, alternative_name, alternative_unit_cents, alternative_image, reason)
    values
      (p_order, l.position, l.variant_id, total, missing, l.unit_price_cents, now() + interval '24 hours',
       alt_id, left(alt_name, 220), alt_cents, alt_image, why);

    if missing > 0 then
      insert into public.stock_movements (variant_id, location_id, kind, qty, reference, note, actor)
      values (l.variant_id, private.online_location(), 'adjust', -missing, o.number,
        case when why = 'out_of_stock' then 'Shelf empty when packing' else 'Not on the shelf when packing' end, (select auth.uid()));
    end if;
    -- An empty shelf means the records are wrong for the whole item, not just this order's units:
    -- bring them to nothing, so the store stops selling what isn't there.
    if why = 'out_of_stock' then
      select coalesce(sum(on_hand), 0) into left_on_shelf
      from public.stock_levels where variant_id = l.variant_id and location_id = private.online_location();
      if left_on_shelf > 0 then
        insert into public.stock_movements (variant_id, location_id, kind, qty, reference, note, actor)
        values (l.variant_id, private.online_location(), 'adjust', -left_on_shelf, o.number,
          'Out of stock when packing: the records showed more than the shelf', (select auth.uid()));
      end if;
    end if;
    reported := reported + 1;
    summary := summary || format('%s × %s (%s)', total, l.name, case when why = 'out_of_stock' then 'out of stock' else 'missing' end);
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
