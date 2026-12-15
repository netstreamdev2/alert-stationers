-- Collecting an order at the store. The customer shows the 8-digit code or the QR on their pass; staff
-- scan or type it (on a handheld, or the admin with a scanner) and hand the box over.
--
-- The code now lives in the database alone: it makes the code for the shopper's own pass and checks
-- the one shown at the counter, and an order can only become "collected" through that check. The
-- code is an HMAC of the order's id with a secret kept in Vault as 'collect_code_secret' (set once per
-- project, never in a migration). Same algorithm as before, so codes already shown stay valid.

-- ─── The code ────────────────────────────────────────────────────────────────────────────────
create function private.collect_code(p_order uuid) returns text
language plpgsql stable security definer set search_path = '' as $$
declare
  secret text;
  mac bytea;
  n numeric;
begin
  select decrypted_secret into secret from vault.decrypted_secrets where name = 'collect_code_secret';
  if secret is null or char_length(secret) < 32 then
    return null;
  end if;
  mac := extensions.hmac(convert_to('collect:v1:' || p_order::text, 'UTF8'), convert_to(secret, 'UTF8'), 'sha256');
  -- The first 8 bytes as an unsigned number, mod 10^8 (the bias is far below one in a billion).
  n := ('x' || encode(substring(mac from 1 for 8), 'hex'))::bit(64)::bigint::numeric;
  if n < 0 then
    n := n + 18446744073709551616;
  end if;
  return lpad((n % 100000000)::text, 8, '0');
end $$;

-- Orders that can still be collected.
create function private.collectable(o public.orders) returns boolean
language sql stable set search_path = '' as $$
  select o.fulfilment = 'collect' and o.paid_at is not null and o.status in ('paid', 'packing', 'packed', 'ready')
$$;

-- The shopper's own code, for their pass (web, app, PDF). Null when there's nothing to collect.
create function public.my_collect_code(p_order uuid) returns text
language plpgsql stable security definer set search_path = '' as $$
declare
  o public.orders;
begin
  select * into o from public.orders where id = p_order and user_id = (select auth.uid());
  if not found or not private.collectable(o) then
    return null;
  end if;
  return private.collect_code(p_order);
end $$;

-- ─── At the counter ──────────────────────────────────────────────────────────────────────────
-- Every code staff try, right or wrong: wrong ones are limited, and a hand-over needs a right one.
create table public.collect_attempts (
  id bigint generated always as identity primary key,
  staff_id uuid not null references public.staff (user_id) on delete cascade,
  order_id uuid references public.orders (id) on delete cascade,
  at timestamptz not null default now(),
  ok boolean not null
);
create index collect_attempts_staff on public.collect_attempts (staff_id, at desc);
create index collect_attempts_order on public.collect_attempts (order_id);
-- Written and read only by the functions below.
alter table public.collect_attempts enable row level security;

-- What a scanned QR (ASCOLLECT:AS-100046:12345678) or typed 8-digit code is. Wrong codes don't raise:
-- they're answered and counted, and after 8 in 10 minutes this person has to wait.
create function public.collect_lookup(p_code text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  me uuid := (select auth.uid());
  raw text := upper(trim(coalesce(p_code, '')));
  parts text[];
  wanted_number text;
  digits text;
  o public.orders;
  found_count int := 0;
  misses int;
  r public.orders;
  store_name text;
  store_code text;
  items jsonb;
  handed_at timestamptz;
  handed_by text;
begin
  if not private.staff_can('{order_handler}') then
    raise exception 'Collections need an MFA-verified order handler' using errcode = 'PT403';
  end if;
  select count(*) into misses from public.collect_attempts
  where staff_id = me and not ok and at > now() - interval '10 minutes';
  if misses >= 8 then
    return jsonb_build_object('ok', false, 'reason', 'locked');
  end if;

  parts := regexp_match(raw, '^ASCOLLECT:(AS-\d{6,9}):(\d{8})$');
  if parts is not null then
    wanted_number := parts[1];
    digits := parts[2];
  else
    digits := regexp_replace(raw, '[\s-]', '', 'g');
    if digits !~ '^\d{8}$' then
      return jsonb_build_object('ok', false, 'reason', 'unreadable');
    end if;
  end if;

  if wanted_number is not null then
    select * into o from public.orders where number = wanted_number;
    if found and private.collect_code(o.id) = digits then
      found_count := 1;
    end if;
  else
    for r in
      select * from public.orders
      where fulfilment = 'collect' and status in ('paid', 'packing', 'packed', 'ready')
    loop
      if private.collectable(r) and private.collect_code(r.id) = digits then
        found_count := found_count + 1;
        o := r;
      end if;
    end loop;
  end if;

  if found_count = 0 then
    insert into public.collect_attempts (staff_id, ok) values (me, false);
    return jsonb_build_object('ok', false, 'reason', 'wrong', 'left', greatest(0, 7 - misses));
  end if;
  if found_count > 1 then
    -- Two open orders share these 8 digits: the QR (which names the order) settles it.
    return jsonb_build_object('ok', false, 'reason', 'ambiguous');
  end if;
  insert into public.collect_attempts (staff_id, order_id, ok) values (me, o.id, true);

  select l.name, l.code into store_name, store_code from public.locations l where l.id = o.collect_location_id;
  -- What's in the box: the counts picked (the alternative's name when it was swapped), or the order's
  -- lines for an order packed before counts were kept.
  select coalesce(jsonb_agg(jsonb_build_object('name', x.name, 'option', x.option, 'qty', x.qty) order by x.position, x.alternative), '[]')
  into items
  from (
    select p.position, p.alternative, p.qty,
      case when p.alternative then coalesce(s.alternative_name, l.name) else l.name end as name,
      case when p.alternative then null else l.option_label end as option
    from public.order_picks p
    join public.order_lines l on l.order_id = p.order_id and l.position = p.position
    left join public.order_shortfalls s on s.order_id = p.order_id and s.position = p.position
    where p.order_id = o.id and p.qty > 0
  ) x;
  if items = '[]'::jsonb then
    select coalesce(jsonb_agg(jsonb_build_object('name', l.name, 'option', l.option_label, 'qty', l.qty - l.short_qty) order by l.position), '[]')
    into items
    from public.order_lines l where l.order_id = o.id and l.qty > l.short_qty;
  end if;
  if o.status = 'collected' then
    select e.at, s.display_name into handed_at, handed_by
    from public.order_events e left join public.staff s on s.user_id = e.actor
    where e.order_id = o.id and e.kind = 'status' and e.status = 'collected'
    order by e.id desc limit 1;
  end if;

  return jsonb_build_object(
    'ok', true,
    'order', jsonb_build_object(
      'id', o.id,
      'number', o.number,
      'status', o.status,
      'name', coalesce(nullif(trim(o.contact ->> 'name'), ''), 'No name given'),
      'store', case when store_name is null then null else jsonb_build_object('name', store_name, 'code', store_code) end,
      'items', items,
      'collectedAt', handed_at,
      'collectedBy', handed_by
    )
  );
end $$;

-- Handing the box over. Needs a right code for this order, from the same person, in the last 10 minutes.
create function public.order_hand_over(p_order uuid) returns public.order_status
language plpgsql security definer set search_path = '' as $$
declare
  o public.orders;
begin
  if not private.staff_can('{order_handler}') then
    raise exception 'Collections need an MFA-verified order handler' using errcode = 'PT403';
  end if;
  select * into o from public.orders where id = p_order for update;
  if not found then
    raise exception 'No such order' using errcode = 'PT404';
  end if;
  if not exists (
    select 1 from public.collect_attempts
    where order_id = p_order and staff_id = (select auth.uid()) and ok and at > now() - interval '10 minutes'
  ) then
    raise exception 'Scan or type the customer''s code first' using errcode = 'PT403';
  end if;
  if o.status = 'collected' then
    raise exception 'It''s already been collected' using errcode = 'PT409';
  end if;
  if o.fulfilment <> 'collect' or o.status not in ('packed', 'ready') then
    raise exception 'It isn''t packed yet' using errcode = 'PT409';
  end if;

  perform set_config('alert.hand_over', 'on', true);
  update public.orders set status = 'collected' where id = p_order;
  perform set_config('alert.hand_over', '', true);
  insert into public.order_events (order_id, kind, status, note, actor)
  values (p_order, 'status', 'collected', 'Handed over at the counter. Collection code checked.', (select auth.uid()));
  perform private.audit_event('order_hand_over', 'orders', o.number, jsonb_build_object('from', o.status));
  return 'collected';
end $$;

-- Nothing else marks an order collected, the admin's "next step" included.
create function private.collected_only_by_hand_over() returns trigger
language plpgsql set search_path = '' as $$
begin
  if coalesce(current_setting('alert.hand_over', true), '') <> 'on' then
    raise exception 'An order is collected by checking the customer''s code' using errcode = 'PT409';
  end if;
  return new;
end $$;
create trigger orders_collected_only_by_hand_over before update of status on public.orders
  for each row when (new.status = 'collected' and old.status is distinct from 'collected')
  execute function private.collected_only_by_hand_over();

-- "Ready to collect" now says what to show at the counter.
create or replace function private.notify_order_event() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  o public.orders;
  t text;
  b text;
  items int;
  one_name text;
  decide timestamptz;
  needs boolean := false;
  alert_kind text := 'order';
begin
  select * into o from public.orders where id = new.order_id;
  if not found then
    return null;
  end if;
  if new.kind = 'shortfall' then
    if new.note not like 'Missing at packing:%' then
      return null;
    end if;
    -- The items this report added: written in this same transaction, so stamped with the same now().
    select count(*)::int, min(l.name), min(s.decide_by) into items, one_name, decide
    from public.order_shortfalls s join public.order_lines l on l.order_id = s.order_id and l.position = s.position
    where s.order_id = o.id and s.reported_at = now();
    if items = 0 then
      return null;
    end if;
    t := case when items = 1 then format('We couldn''t find %s', one_name) else format('We couldn''t find %s items in %s', items, o.number) end;
    b := format('Order %s waits for your choice: an alternative, waiting for it, or a refund. Choose by %s, or we refund it.',
      o.number, private.sa_time(decide));
    needs := true;
    alert_kind := 'shortfall';
  elsif new.kind = 'paid' then
    t := format('Order %s is confirmed', o.number);
    b := 'We have your payment. We''ll let you know as soon as it''s packed.';
  elsif new.kind = 'cancelled' then
    t := format('Order %s is cancelled', o.number);
    b := coalesce(nullif(new.note, ''), 'Your order was cancelled.');
  elsif new.kind = 'status' then
    case new.status::text
      when 'packed' then
        t := format('Order %s is packed', o.number);
        b := case when o.fulfilment = 'collect' then 'It''s nearly ready for you to collect. We''ll tell you when it is.'
                  else 'It''s packed and waiting for the courier.' end;
      when 'shipped' then
        t := format('Order %s is with the courier', o.number);
        b := 'It''s on its way. We''ll tell you when it''s out for delivery.';
      when 'out_for_delivery' then
        t := format('Order %s is out for delivery', o.number);
        b := 'It arrives today.';
      when 'delivered' then
        t := format('Order %s is delivered', o.number);
        b := 'Enjoy! If anything isn''t right, you can ask for a return from the order page.';
      when 'ready' then
        t := format('Order %s is ready to collect', o.number);
        b := 'Show your collection code or QR at the counter. It''s on your order page.';
      when 'collected' then
        t := format('Order %s is collected', o.number);
        b := 'Thanks for shopping with us.';
      else
        return null;
    end case;
  else
    return null;
  end if;
  perform private.notify(o.user_id, alert_kind, t, b, '/orders/' || o.number, o.id, needs);
  return null;
end $$;

revoke execute on function private.collect_code(uuid), private.collectable(public.orders), private.collected_only_by_hand_over()
  from public, anon, authenticated;
revoke execute on function public.my_collect_code(uuid), public.collect_lookup(text), public.order_hand_over(uuid) from public, anon;
grant execute on function public.my_collect_code(uuid), public.collect_lookup(text), public.order_hand_over(uuid) to authenticated;
