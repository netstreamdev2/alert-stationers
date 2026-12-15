-- One picker per order. A picker takes an order before picking it: nobody else can pick it in the
-- app, and they can't take another until it's packed. The hold belongs to the person, not to the
-- device they're holding. The admin can still pick any order; it shows who is on it, and can free it.

create table public.order_claims (
  id bigint generated always as identity primary key,
  order_id uuid not null references public.orders (id) on delete cascade,
  staff_id uuid not null references public.staff (user_id) on delete cascade,
  claimed_at timestamptz not null default now(),
  -- Set once, when the order is packed (or otherwise leaves picking), or staff free it.
  released_at timestamptz
);
create unique index order_claims_one_picker on public.order_claims (order_id) where released_at is null;
create index order_claims_order on public.order_claims (order_id);
create index order_claims_staff on public.order_claims (staff_id) where released_at is null;
create trigger order_claims_audit after insert or update or delete on public.order_claims
  for each row execute function private.audit_row('order_id,id');

alter table public.order_claims enable row level security;
grant select on public.order_claims to authenticated;
-- Order handlers only. Every change goes through the functions below.
create policy order_claims_read on public.order_claims for select to authenticated
  using (private.staff_can('{order_handler}'));
alter publication supabase_realtime add table public.order_claims;

-- The order this person must finish before taking another, if there is one. An order with everything
-- in the box that only waits for the customer's answer on a missing item (or for stock) isn't in the way.
create function private.unfinished_order(p_staff uuid) returns text
language sql stable security definer set search_path = '' as $$
  select o.number
  from public.order_claims c
  join public.orders o on o.id = c.order_id
  where c.staff_id = p_staff and c.released_at is null and o.status = 'paid'
    and not (
      private.picking_left(o.id) = 0
      and exists (select 1 from public.order_shortfalls s where s.order_id = o.id and s.resolved_at is null)
    )
  order by c.claimed_at
  limit 1
$$;

-- "Yes, I'll pick this one."
create function public.order_claim(p_order uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  me uuid := (select auth.uid());
  holder uuid;
  holder_name text;
  unfinished text;
begin
  perform private.order_for_picking(p_order);
  -- The same person on two devices at once still ends up with one order.
  perform pg_advisory_xact_lock(hashtextextended('order_claim:' || me::text, 0));

  select c.staff_id, s.display_name into holder, holder_name
  from public.order_claims c
  join public.staff s on s.user_id = c.staff_id
  where c.order_id = p_order and c.released_at is null;
  if holder = me then
    return;
  end if;
  if holder is not null then
    raise exception '% is already picking this order', holder_name using errcode = 'PT409';
  end if;

  unfinished := private.unfinished_order(me);
  if unfinished is not null then
    raise exception 'Finish order % first', unfinished using errcode = 'PT409';
  end if;
  insert into public.order_claims (order_id, staff_id) values (p_order, me);
end $$;

-- Frees an order for someone else to take (the admin's button). What's been counted stays counted.
create function public.order_claim_release(p_order uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not private.staff_can('{order_handler}') then
    raise exception 'Picking needs an MFA-verified order handler' using errcode = 'PT403';
  end if;
  update public.order_claims set released_at = now() where order_id = p_order and released_at is null;
end $$;

-- A scan from the picking app: counts only for the person who holds the order. The admin's pick list
-- keeps order_pick_scan and order_pick_set, which any order handler may use.
create function public.order_pick_scan_held(p_order uuid, p_code text) returns jsonb
language plpgsql security definer set search_path = '' as $$
begin
  perform private.order_for_picking(p_order);
  if not exists (
    select 1 from public.order_claims
    where order_id = p_order and staff_id = (select auth.uid()) and released_at is null
  ) then
    raise exception 'You''re not picking this order any more' using errcode = 'PT423';
  end if;
  return public.order_pick_scan(p_order, p_code);
end $$;

-- Packed, cancelled or refunded: nobody is picking it any more, whoever moved it on.
create function private.release_order_claim() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  update public.order_claims set released_at = now() where order_id = new.id and released_at is null;
  return null;
end $$;
create trigger orders_release_claim after update of status on public.orders
  for each row when (old.status = 'paid' and new.status <> 'paid')
  execute function private.release_order_claim();

-- Someone whose access is switched off, or who no longer does orders, frees what they held.
create function private.release_staff_claims() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  update public.order_claims set released_at = now() where staff_id = new.user_id and released_at is null;
  return null;
end $$;
create trigger staff_release_claims after update on public.staff
  for each row when (not new.active or new.role not in ('owner', 'order_handler'))
  execute function private.release_staff_claims();

revoke execute on function private.unfinished_order(uuid), private.release_order_claim(), private.release_staff_claims()
  from public, anon, authenticated;
revoke execute on function public.order_claim(uuid), public.order_claim_release(uuid), public.order_pick_scan_held(uuid, text)
  from public, anon;
grant execute on function public.order_claim(uuid), public.order_claim_release(uuid), public.order_pick_scan_held(uuid, text)
  to authenticated;
