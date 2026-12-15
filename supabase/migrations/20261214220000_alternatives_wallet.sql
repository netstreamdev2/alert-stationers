-- Alternatives the customer picks from, and a wallet for the difference.
--
-- Until now an alternative existed only if a picker thought to suggest one. Now, when an item is
-- reported missing, the database offers up to three on its own: items on sale, in stock for the
-- whole quantity, never dearer than what the customer paid and worth at least half of it, and only
-- the same item in another option or the same kind of item (pencils for pencils, never ink
-- cartridges for pencils). No AI: a plain score where the same item, the same brand, shared tags and
-- a closer price count. When nothing fits, nothing is offered: waiting or a refund is better than a
-- poor swap. A picker's own suggestion still comes first.
--
-- When the chosen alternative costs less, the difference goes to the customer's wallet instead of a
-- small card refund. The wallet is an append-only ledger. Taking money out of it is a refund back to
-- how the customer paid for the order the credit came from, so it can never be sent anywhere else.

-- ─── The offers ──────────────────────────────────────────────────────────────────────────────
create table public.order_shortfall_options (
  shortfall_id bigint not null references public.order_shortfalls (id) on delete cascade,
  rank int not null check (rank between 0 and 9),
  variant_id uuid not null references public.variants (id) on delete restrict,
  -- Copied when offered, so the customer sees what they were offered even if the product changes.
  name text not null check (char_length(name) between 1 and 220),
  unit_cents int not null check (unit_cents > 0),
  image text check (image ~ '^/[A-Za-z0-9][A-Za-z0-9/_.-]*$' and image !~ '\.\.'),
  source text not null check (source in ('staff', 'match')),
  primary key (shortfall_id, rank),
  unique (shortfall_id, variant_id)
);
create index order_shortfall_options_variant on public.order_shortfall_options (variant_id);
create trigger order_shortfall_options_audit after insert or update or delete on public.order_shortfall_options
  for each row execute function private.audit_row('shortfall_id,rank');

alter table public.order_shortfall_options enable row level security;
grant select on public.order_shortfall_options to authenticated;
create policy order_shortfall_options_read on public.order_shortfall_options for select to authenticated
  using (
    exists (
      select 1 from public.order_shortfalls f join public.orders o on o.id = f.order_id
      where f.id = shortfall_id and o.user_id = (select auth.uid()) and private.is_account()
    )
    or private.staff_can('{order_handler}')
  );

-- From now on the alternative_* columns hold the alternative the customer chose, not an offer.
alter table public.order_shortfalls
  add column credit_cents int not null default 0 check (credit_cents >= 0);

insert into public.order_shortfall_options (shortfall_id, rank, variant_id, name, unit_cents, image, source)
select id, 0, alternative_variant_id, alternative_name, alternative_unit_cents, alternative_image, 'staff'
from public.order_shortfalls where alternative_variant_id is not null;
update public.order_shortfalls
set alternative_variant_id = null, alternative_name = null, alternative_unit_cents = null, alternative_image = null
where choice is distinct from 'alternative';

-- ─── Matching ────────────────────────────────────────────────────────────────────────────────
-- Items that could stand in for p_variant: on sale, between half of p_max_cents and p_max_cents each,
-- the same product or the same subcategory, and in stock for p_qty.
create function private.match_alternatives(p_variant uuid, p_qty int, p_max_cents int, p_limit int)
returns table (variant_id uuid, name text, unit_cents int, image text)
language sql stable security definer set search_path = '' as $$
  with me as (
    select v.id, v.product_id, p.brand, p.category_slug, p.subcategory_slug, p.tags
    from public.variants v join public.products p on p.id = v.product_id
    where v.id = p_variant
  ),
  scored as (
    select v.id,
           p.name || coalesce(' · ' || v.option_label, '') as name,
           coalesce(v.price_cents, p.price_cents) as cents,
           coalesce(v.image, p.image) as image,
           case when v.product_id = me.product_id then 100 else 60 end
             + case when p.brand = me.brand then 15 else 0 end
             + 5 * cardinality(array(select unnest(p.tags) intersect select unnest(me.tags))) as score
    from me
    join public.products p on p.status = 'active'
      and (p.id = me.product_id or (p.category_slug = me.category_slug and p.subcategory_slug = me.subcategory_slug))
    join public.variants v on v.product_id = p.id and v.active and v.id <> me.id
    -- Never dearer, and not a token swap: at least half the value of what was paid.
    where coalesce(v.price_cents, p.price_cents) <= p_max_cents
      and coalesce(v.price_cents, p.price_cents) * 2 >= p_max_cents
  ),
  best as (
    select * from scored order by score desc, cents desc limit 200
  )
  select b.id, left(b.name, 220), b.cents, b.image
  from best b
  join public.get_availability(array(select id from best)) a on a.variant_id = b.id
  where a.available >= p_qty
  -- Closer to what they paid scores higher: the customer gets the most for their money.
  order by b.score + 40.0 * b.cents / greatest(p_max_cents, 1) desc, b.cents desc, b.name
  limit p_limit
$$;

-- Write the offers for a shortfall: the picker's suggestion first (if any), then the best matches,
-- up to three in all. Adds to offers already made, never repeating one.
create function private.offer_alternatives(p_shortfall bigint, p_staff_pick uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  s public.order_shortfalls;
  next_rank int;
  m record;
begin
  select * into s from public.order_shortfalls where id = p_shortfall;
  select coalesce(max(rank) + 1, 0) into next_rank from public.order_shortfall_options where shortfall_id = s.id;
  if p_staff_pick is not null and next_rank = 0 then
    insert into public.order_shortfall_options (shortfall_id, rank, variant_id, name, unit_cents, image, source)
    select s.id, 0, v.id, left(p.name || coalesce(' · ' || v.option_label, ''), 220), coalesce(v.price_cents, p.price_cents),
           coalesce(v.image, p.image), 'staff'
    from public.variants v join public.products p on p.id = v.product_id
    where v.id = p_staff_pick;
    next_rank := 1;
  end if;
  for m in
    select * from private.match_alternatives(s.variant_id, s.qty, s.unit_price_cents, 6) a
    where not exists (select 1 from public.order_shortfall_options o where o.shortfall_id = s.id and o.variant_id = a.variant_id)
  loop
    exit when next_rank >= 3;
    insert into public.order_shortfall_options (shortfall_id, rank, variant_id, name, unit_cents, image, source)
    values (s.id, next_rank, m.variant_id, m.name, m.unit_cents, m.image, 'match');
    next_rank := next_rank + 1;
  end loop;
end $$;

-- ─── The wallet ──────────────────────────────────────────────────────────────────────────────
create table public.wallet_entries (
  id bigint generated always as identity primary key,
  user_id uuid not null references auth.users (id) on delete restrict,
  -- The order the money came from (or goes back to). A withdrawal is a refund against it.
  order_id uuid not null references public.orders (id) on delete restrict,
  shortfall_id bigint references public.order_shortfalls (id) on delete restrict,
  kind text not null check (kind in ('credit', 'withdrawal', 'reversal')),
  cents int not null check (cents between -10000000 and 10000000 and cents <> 0),
  note text not null check (char_length(note) between 1 and 300),
  actor uuid default auth.uid(),
  at timestamptz not null default now(),
  check ((kind = 'credit') = (cents > 0))
);
create index wallet_entries_user on public.wallet_entries (user_id, at desc);
create index wallet_entries_order on public.wallet_entries (order_id);
create index wallet_entries_shortfall on public.wallet_entries (shortfall_id);
create trigger wallet_entries_append_only before update or delete on public.wallet_entries
  for each row execute function private.forbid_change();
create trigger wallet_entries_audit after insert on public.wallet_entries
  for each row execute function private.audit_row('id');

alter table public.wallet_entries enable row level security;
grant select on public.wallet_entries to authenticated;
create policy wallet_entries_read on public.wallet_entries for select to authenticated
  using ((user_id = (select auth.uid()) and private.is_account()) or private.staff_can('{order_handler}'));

-- One wallet change at a time per customer, so the balance can never go below nothing.
create function private.wallet_lock(p_user uuid) returns void
language sql security definer set search_path = '' as $$
  select pg_advisory_xact_lock(hashtextextended('wallet:' || p_user::text, 0))
$$;

create function public.wallet_balance() returns int
language sql stable security definer set search_path = '' as $$
  select case when private.is_account()
    then coalesce((select sum(cents) from public.wallet_entries where user_id = (select auth.uid())), 0)::int
    else 0 end
$$;

-- Take money out: refunded back to how the customer paid, from the orders the credit came from,
-- oldest first. Staff see each as a refund due on the Payments page.
create function public.wallet_withdraw(p_cents int) returns int
language plpgsql security definer set search_path = '' as $$
declare
  me uuid := (select auth.uid());
  balance int;
  left_to_take int := p_cents;
  take int;
  src record;
begin
  if me is null or not private.is_account() then
    raise exception 'Sign in to use your wallet' using errcode = 'PT403';
  end if;
  perform private.rate_limit('wallet_withdraw:' || me::text, 5, interval '1 hour');
  perform private.wallet_lock(me);
  select coalesce(sum(cents), 0) into balance from public.wallet_entries where user_id = me;
  if p_cents is null or p_cents < 1 or p_cents > balance then
    raise exception 'You can take out up to %', private.rand(balance) using errcode = 'PT422';
  end if;

  for src in
    select w.order_id, o.number, o.status, sum(w.cents)::int as cents
    from public.wallet_entries w join public.orders o on o.id = w.order_id
    where w.user_id = me
    group by w.order_id, o.number, o.status
    having sum(w.cents) > 0
    order by min(w.at)
  loop
    exit when left_to_take = 0;
    take := least(src.cents, left_to_take);
    insert into public.wallet_entries (user_id, order_id, kind, cents, note)
    values (me, src.order_id, 'withdrawal', -take, format('Back to how you paid for %s', src.number));
    insert into public.order_events (order_id, kind, status, note, actor)
    values (src.order_id, 'refund_due', src.status,
      format('%s refund due: wallet withdrawal (back to how they paid)', private.rand(take)), me);
    left_to_take := left_to_take - take;
  end loop;

  perform private.audit_event('wallet_withdraw', 'wallet_entries', me::text, jsonb_build_object('cents', p_cents));
  return balance - p_cents;
end $$;

-- ─── Reporting offers alternatives by itself ─────────────────────────────────────────────────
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
  new_id bigint;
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
    if alt is not null then
      if alt = l.variant_id then
        raise exception 'The alternative must be a different item' using errcode = 'PT422';
      end if;
      if not exists (
        select 1 from public.variants v join public.products p on p.id = v.product_id
        where v.id = alt and v.active and p.status = 'active'
      ) then
        raise exception 'That alternative isn''t on sale' using errcode = 'PT422';
      end if;
    end if;

    insert into public.order_shortfalls (order_id, position, variant_id, qty, shelf_qty, unit_price_cents, decide_by, reason)
    values (p_order, l.position, l.variant_id, total, missing, l.unit_price_cents, now() + interval '24 hours', why)
    returning id into new_id;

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
    -- After the stock correction, so an empty shelf never offers the same item back.
    perform private.offer_alternatives(new_id, alt);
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

-- ─── The choice, now naming which alternative ────────────────────────────────────────────────
drop function public.order_choose_shortfall(bigint, text);

create function public.order_choose_shortfall(p_shortfall bigint, p_choice text, p_alternative uuid default null)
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
  on_order int;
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
      perform private.wallet_lock(o.user_id);
      select coalesce(sum(cents), 0) into on_order from public.wallet_entries where user_id = o.user_id and order_id = s.order_id;
      if on_order < s.credit_cents then
        raise exception 'The difference has already been taken out of the wallet, so this can''t change' using errcode = 'PT409';
      end if;
      insert into public.wallet_entries (user_id, order_id, shortfall_id, kind, cents, note)
      values (o.user_id, s.order_id, s.id, 'reversal', -s.credit_cents, left(format('%s not sent after all', s.alternative_name), 300));
    end if;
  end if;

  if p_choice = 'alternative' then
    insert into public.stock_movements (variant_id, location_id, kind, qty, reference, note, actor)
    values (opt.variant_id, private.online_location(), 'sale', -s.qty, o.number, left('Alternative for ' || line_name, 500), null);
    credit := greatest(0, s.qty * (s.unit_price_cents - opt.unit_cents));
  elsif p_choice = 'refund' then
    refund := s.qty * s.unit_price_cents;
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
    insert into public.wallet_entries (user_id, order_id, shortfall_id, kind, cents, note)
    values (o.user_id, s.order_id, s.id, 'credit', credit,
      left(format('The difference: %s × %s instead of %s', s.qty, opt.name, line_name), 300));
  end if;
  if refund > 0 then
    perform private.shortfall_refund_due(s.order_id, refund, format('%s refund due: %s × %s (not available)', private.rand(refund), s.qty, line_name));
  end if;
  perform private.close_if_nothing_left(s.order_id);
  update public.orders set updated_at = now() where id = s.order_id;
  return jsonb_build_object('choice', p_choice, 'refund_cents', refund, 'credit_cents', credit);
end $$;

-- Items still open get offers too.
select private.offer_alternatives(id, null)
from public.order_shortfalls
where resolved_at is null and choice is distinct from 'alternative';

revoke execute on function private.match_alternatives(uuid, int, int, int), private.offer_alternatives(bigint, uuid),
  private.wallet_lock(uuid) from public, anon, authenticated;
revoke execute on function public.order_choose_shortfall(bigint, text, uuid), public.wallet_balance(), public.wallet_withdraw(int)
  from public, anon;
grant execute on function public.order_choose_shortfall(bigint, text, uuid), public.wallet_balance(), public.wallet_withdraw(int)
  to authenticated;
