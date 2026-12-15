-- The alternative a customer chose can be missing from the shelf too. The picker reports it like any
-- missing item: the stock records are corrected, whatever of it was already in the box goes back on
-- the shelf, the swap is undone (its wallet difference taken back), and the customer chooses again
-- within 24 hours from fresh alternatives, never the one that wasn't there.
--
-- If they already spent the swap's difference from their wallet, it can't be taken back. That amount
-- stays with them as credit_kept and comes off whatever they choose next, so nobody is paid twice,
-- and waiting for the original (which pays nothing) is no longer offered for that item.

alter table public.order_shortfalls
  add column failed_alternatives uuid[] not null default '{}',
  add column failed_name text check (char_length(failed_name) <= 220),
  add column credit_kept int not null default 0 check (credit_kept >= 0);

comment on column public.order_shortfalls.failed_alternatives is 'Alternatives chosen but missing at packing: never offered again for this item.';
comment on column public.order_shortfalls.failed_name is 'The last alternative chosen but missing at packing, to tell the customer.';
comment on column public.order_shortfalls.credit_kept is 'Swap difference already spent from the wallet when that swap fell through: deducted from the next choice.';

-- Offers leave out alternatives that weren't there, and never cost more than what the customer has
-- effectively paid per unit once kept credit is counted.
create or replace function private.offer_alternatives(p_shortfall bigint, p_staff_pick uuid)
returns void
language plpgsql security definer set search_path = '' as $$
declare
  s public.order_shortfalls;
  next_rank int;
  m record;
  paid_each int;
begin
  select * into s from public.order_shortfalls where id = p_shortfall;
  paid_each := greatest(0, s.unit_price_cents - (s.credit_kept + s.qty - 1) / s.qty);
  select coalesce(max(rank) + 1, 0) into next_rank from public.order_shortfall_options where shortfall_id = s.id;
  if p_staff_pick is not null and next_rank = 0 and not (p_staff_pick = any (s.failed_alternatives)) then
    insert into public.order_shortfall_options (shortfall_id, rank, variant_id, name, unit_cents, image, source)
    select s.id, 0, v.id, left(p.name || coalesce(' · ' || v.option_label, ''), 220), coalesce(v.price_cents, p.price_cents),
           coalesce(v.image, p.image), 'staff'
    from public.variants v join public.products p on p.id = v.product_id
    where v.id = p_staff_pick;
    next_rank := 1;
  end if;
  for m in
    select * from private.match_alternatives(s.variant_id, s.qty, paid_each, 6) a
    where not exists (select 1 from public.order_shortfall_options o where o.shortfall_id = s.id and o.variant_id = a.variant_id)
      and not (a.variant_id = any (s.failed_alternatives))
  loop
    exit when next_rank >= 3;
    insert into public.order_shortfall_options (shortfall_id, rank, variant_id, name, unit_cents, image, source)
    values (s.id, next_rank, m.variant_id, m.name, m.unit_cents, m.image, 'match');
    next_rank := next_rank + 1;
  end loop;
end $$;

-- The picker can't find the alternative. Returns how many of it were already in the box (they go
-- back on the shelf) and how many were missing.
create function public.order_alternative_missing(p_order uuid, p_position int, p_reason text)
returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  o public.orders;
  s public.order_shortfalls;
  line_name text;
  found_qty int;
  missing int;
  left_on_shelf int;
  src record;
  on_source int;
  take int;
  kept int := 0;
  decide timestamptz := now() + interval '24 hours';
begin
  o := private.order_for_picking(p_order);
  if p_reason is null or p_reason not in ('missing', 'out_of_stock') then
    raise exception 'Say whether it''s missing or out of stock' using errcode = 'PT422';
  end if;
  select * into s from public.order_shortfalls
  where order_id = p_order and position = p_position and choice = 'alternative'
  for update;
  if not found then
    raise exception 'That line has no alternative to report' using errcode = 'PT404';
  end if;
  select name into line_name from public.order_lines where order_id = p_order and position = p_position;
  select least(s.qty, coalesce(max(qty), 0)) into found_qty
  from public.order_picks where order_id = p_order and position = p_position and alternative;
  missing := s.qty - found_qty;

  -- Stock: the swap's sale is undone (what was found goes back on the shelf), and what wasn't there
  -- comes off the records. An empty shelf takes the records down to what's being put back.
  insert into public.stock_movements (variant_id, location_id, kind, qty, reference, note, actor)
  values (s.alternative_variant_id, private.online_location(), 'adjust', s.qty, o.number,
    left('Alternative not sent: ' || s.alternative_name, 500), (select auth.uid()));
  if missing > 0 then
    insert into public.stock_movements (variant_id, location_id, kind, qty, reference, note, actor)
    values (s.alternative_variant_id, private.online_location(), 'adjust', -missing, o.number,
      case when p_reason = 'out_of_stock' then 'Shelf empty when packing' else 'Not on the shelf when packing' end, (select auth.uid()));
  end if;
  if p_reason = 'out_of_stock' then
    select coalesce(sum(on_hand), 0) - found_qty into left_on_shelf
    from public.stock_levels where variant_id = s.alternative_variant_id and location_id = private.online_location();
    if left_on_shelf > 0 then
      insert into public.stock_movements (variant_id, location_id, kind, qty, reference, note, actor)
      values (s.alternative_variant_id, private.online_location(), 'adjust', -left_on_shelf, o.number,
        'Out of stock when packing: the records showed more than the shelf', (select auth.uid()));
    end if;
  end if;
  delete from public.order_picks where order_id = p_order and position = p_position and alternative;

  -- The swap's wallet difference comes back out, from wherever it was recorded. Whatever they have
  -- already spent stays with them as kept credit, taken off their next choice.
  if s.credit_cents > 0 then
    perform private.wallet_lock(o.user_id);
    for src in
      select w.order_id, w.for_order, sum(w.cents)::int as cents
      from public.wallet_entries w
      where w.shortfall_id = s.id
      group by w.order_id, w.for_order
      having sum(w.cents) > 0
    loop
      select coalesce(sum(cents), 0) into on_source from public.wallet_entries where user_id = o.user_id and order_id = src.order_id;
      take := least(src.cents, greatest(on_source, 0));
      if take > 0 then
        insert into public.wallet_entries (user_id, order_id, for_order, shortfall_id, kind, cents, note)
        values (o.user_id, src.order_id, src.for_order, s.id, 'reversal', -take,
          left(format('%s couldn''t be found, so it isn''t coming', s.alternative_name), 300));
      end if;
      kept := kept + (src.cents - take);
    end loop;
  end if;

  update public.order_shortfalls
  set failed_alternatives = failed_alternatives || s.alternative_variant_id, failed_name = s.alternative_name,
      credit_kept = credit_kept + kept,
      choice = null, chosen_by = null, chosen_at = null,
      alternative_variant_id = null, alternative_name = null, alternative_unit_cents = null, alternative_image = null,
      credit_cents = 0, refund_cents = 0, resolved_at = null, decide_by = decide
  where id = s.id;
  delete from public.order_shortfall_options where shortfall_id = s.id;
  perform private.offer_alternatives(s.id, null);

  insert into public.order_events (order_id, kind, status, note, actor)
  values (p_order, 'shortfall', o.status, left(format('Alternative missing at packing: %s × %s (%s) for %s. The customer chooses again within 24 hours.',
    s.qty, s.alternative_name, case when p_reason = 'out_of_stock' then 'out of stock' else 'missing' end, line_name), 500), (select auth.uid()));
  perform private.notify(o.user_id, 'shortfall',
    left(format('We couldn''t find %s either', s.alternative_name), 200),
    format('Order %s waits for your choice again: another alternative or a refund%s. Choose by %s, or we refund it.',
      o.number, case when s.credit_kept + kept = 0 then ', or waiting for it' else '' end, private.sa_time(decide)),
    '/orders/' || o.number, o.id, true);
  update public.orders set updated_at = now() where id = p_order;
  return jsonb_build_object('found', found_qty, 'missing', missing);
end $$;

-- Choosing again: kept credit comes off what the next choice pays, and waiting (which pays nothing)
-- isn't open while credit is kept.
create or replace function public.order_choose_shortfall(p_shortfall bigint, p_choice text, p_alternative uuid default null)
returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  s public.order_shortfalls;
  o public.orders;
  opt public.order_shortfall_options;
  line_name text;
  staff boolean := private.staff_can('{order_handler}');
  available int;
  refund int := 0;
  credit int := 0;
  back int := 0;
  on_source int;
  src record;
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
  if s.choice = p_choice and (p_choice <> 'alternative' or p_alternative is null or p_alternative = s.alternative_variant_id) then
    return jsonb_build_object('choice', s.choice, 'refund_cents', s.refund_cents, 'credit_cents', s.credit_cents);
  end if;
  if s.choice is not null and not staff and s.choice <> 'wait' then
    raise exception 'That choice is already made' using errcode = 'PT409';
  end if;
  if s.choice = 'refund' and s.refund_cents > 0 then
    raise exception 'A refund already owed can''t be taken back here' using errcode = 'PT409';
  end if;
  if p_choice = 'wait' and s.credit_kept > 0 then
    raise exception 'Choose an alternative or a refund for this one' using errcode = 'PT422';
  end if;
  select name into line_name from public.order_lines where order_id = s.order_id and position = s.position;

  -- Which offer: the one named, or the only one.
  if p_choice = 'alternative' then
    if p_alternative is not null then
      select * into opt from public.order_shortfall_options where shortfall_id = s.id and variant_id = p_alternative;
    elsif (select count(*) from public.order_shortfall_options where shortfall_id = s.id) = 1 then
      select * into opt from public.order_shortfall_options where shortfall_id = s.id;
    end if;
    if opt.variant_id is null then
      raise exception 'Choose one of the alternatives offered' using errcode = 'PT422';
    end if;
    select a.available into available from public.get_availability(array[opt.variant_id]) a;
    if coalesce(available, 0) < s.qty then
      raise exception 'Sorry, that alternative has just sold out. Choose another, or to wait, or a refund.' using errcode = 'PT409';
    end if;
  end if;

  -- Undo what the previous choice committed (staff only: customers can't leave an alternative).
  if s.choice = 'alternative' then
    insert into public.stock_movements (variant_id, location_id, kind, qty, reference, note, actor)
    values (s.alternative_variant_id, private.online_location(), 'adjust', s.qty, o.number, 'Alternative not sent after all', (select auth.uid()));
    if s.credit_cents > 0 then
      -- Take back exactly the wallet entries this swap made, from wherever they were recorded.
      perform private.wallet_lock(o.user_id);
      for src in
        select w.order_id, w.for_order, sum(w.cents)::int as cents
        from public.wallet_entries w
        where w.shortfall_id = s.id
        group by w.order_id, w.for_order
        having sum(w.cents) > 0
      loop
        select coalesce(sum(cents), 0) into on_source from public.wallet_entries where user_id = o.user_id and order_id = src.order_id;
        if on_source < src.cents then
          raise exception 'The difference has already been taken out of the wallet, so this can''t change' using errcode = 'PT409';
        end if;
        insert into public.wallet_entries (user_id, order_id, for_order, shortfall_id, kind, cents, note)
        values (o.user_id, src.order_id, src.for_order, s.id, 'reversal', -src.cents, left(format('%s not sent after all', s.alternative_name), 300));
      end loop;
    end if;
  end if;

  if p_choice = 'alternative' then
    insert into public.stock_movements (variant_id, location_id, kind, qty, reference, note, actor)
    values (opt.variant_id, private.online_location(), 'sale', -s.qty, o.number, left('Alternative for ' || line_name, 500), null);
    credit := greatest(0, s.qty * (s.unit_price_cents - opt.unit_cents) - s.credit_kept);
  elsif p_choice = 'refund' then
    refund := greatest(0, s.qty * s.unit_price_cents - s.credit_kept);
  end if;

  update public.order_shortfalls
  set choice = p_choice, chosen_by = case when staff and o.user_id <> (select auth.uid()) then 'staff' else 'customer' end,
      chosen_at = now(), refund_cents = refund, credit_cents = credit,
      alternative_variant_id = opt.variant_id, alternative_name = opt.name,
      alternative_unit_cents = opt.unit_cents, alternative_image = opt.image,
      resolved_at = case when p_choice = 'wait' then null else now() end
  where id = s.id;

  insert into public.order_events (order_id, kind, status, note, actor)
  values (s.order_id, 'shortfall', 'paid', left(format('%s for %s × %s',
    case p_choice when 'alternative' then 'Alternative chosen (' || opt.name || ')' when 'wait' then 'Waiting for stock' else 'Refund chosen' end,
    s.qty, line_name), 500), (select auth.uid()));
  if credit > 0 then
    perform private.wallet_lock(o.user_id);
    if o.wallet_cents > 0 then
      back := private.wallet_give_back(s.order_id, credit, s.id,
        format('The difference: %s × %s instead of %s', s.qty, opt.name, line_name));
    end if;
    if credit > back then
      insert into public.wallet_entries (user_id, order_id, shortfall_id, kind, cents, note)
      values (o.user_id, s.order_id, s.id, 'credit', credit - back,
        left(format('The difference: %s × %s instead of %s', s.qty, opt.name, line_name), 300));
    end if;
  end if;
  if refund > 0 then
    perform private.shortfall_refund_due(s.order_id, refund, format('%s refund due: %s × %s (not available)', private.rand(refund), s.qty, line_name));
  end if;
  perform private.close_if_nothing_left(s.order_id);
  update public.orders set updated_at = now() where id = s.order_id;
  return jsonb_build_object('choice', p_choice, 'refund_cents', refund, 'credit_cents', credit);
end $$;

-- No answer in time: the refund is what they paid, less any credit they kept.
create or replace function private.settle_shortfalls(p_order uuid)
returns void
language plpgsql security definer set search_path = '' as $$
declare
  s record;
  owed int;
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
    owed := greatest(0, s.qty * s.unit_price_cents - s.credit_kept);
    update public.order_shortfalls
    set choice = 'refund', chosen_by = 'auto', chosen_at = now(), refund_cents = owed, resolved_at = now()
    where id = s.id;
    perform private.shortfall_refund_due(s.order_id, owed,
      format('%s refund due: %s × %s (no choice within 24 hours)', private.rand(owed), s.qty, s.name));
    touched := touched || s.order_id;
  end loop;
  for s in select distinct unnest(touched) as id loop
    perform private.close_if_nothing_left(s.id);
    update public.orders set updated_at = now() where id = s.id;
  end loop;
end $$;

revoke all on function public.order_alternative_missing(uuid, int, text) from public, anon;
grant execute on function public.order_alternative_missing(uuid, int, text) to authenticated;
revoke all on function private.offer_alternatives(bigint, uuid) from public, anon, authenticated;
revoke all on function private.settle_shortfalls(uuid) from public, anon, authenticated;
