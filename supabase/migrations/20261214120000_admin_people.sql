-- Admin: people. The staff self-check before MFA, the owner's customer list, blocking accounts
-- (the store's right of admission), and the owner's staff list and adding staff by email.
--
-- Everything here is owner-only except public.am_i_staff, which only ever answers for the caller.
-- Auth emails live in auth.users, which no client can read; these functions return the few
-- columns the admin needs and nothing else.

-- ─── Am I staff? ─────────────────────────────────────────────────────────────────────────────
-- The admin's two-step page runs before MFA, when staff rows are still hidden (staff_read needs
-- aal2). This answers one question about the caller only, so a shopper who wanders into the admin
-- is sent away before being offered authenticator set-up.
create function public.am_i_staff() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1
    from public.staff s
    join auth.users u on u.id = s.user_id
    where s.user_id = (select auth.uid()) and s.active and not u.is_anonymous
  )
$$;
revoke execute on function public.am_i_staff() from public, anon;
grant execute on function public.am_i_staff() to authenticated;

-- ─── Account blocks ──────────────────────────────────────────────────────────────────────────
-- A blocked account can still sign in and see its own orders (their data is theirs), but can't
-- fill a bag or place an order. Enforced by triggers on the tables themselves, so no path around
-- the bag and order functions can skip it.
create table public.account_blocks (
  user_id uuid primary key references auth.users (id) on delete cascade,
  reason text not null check (char_length(reason) between 3 and 300),
  blocked_by uuid not null default auth.uid(),
  blocked_at timestamptz not null default now()
);
create trigger account_blocks_audit after insert or update or delete on public.account_blocks
  for each row execute function private.audit_row('user_id');

alter table public.account_blocks enable row level security;
grant select, insert, delete on public.account_blocks to authenticated;
create policy account_blocks_owner_read on public.account_blocks for select to authenticated
  using (private.staff_can('{}'));
create policy account_blocks_owner_insert on public.account_blocks for insert to authenticated
  with check (
    private.staff_can('{}')
    and blocked_by = (select auth.uid())
    -- Staff are managed on the staff page (deactivate), never blocked as shoppers.
    and not exists (select 1 from public.staff s where s.user_id = account_blocks.user_id)
  );
create policy account_blocks_owner_delete on public.account_blocks for delete to authenticated
  using (private.staff_can('{}'));

create function private.is_blocked(p_user uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.account_blocks b where b.user_id = p_user)
$$;

create function private.refuse_blocked_bag() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  -- Taking things out of the bag is always allowed.
  if tg_op = 'UPDATE' and new.qty <= old.qty then
    return new;
  end if;
  if exists (
    select 1 from public.carts c
    where c.id = new.cart_id and private.is_blocked(c.owner_id)
  ) then
    raise exception 'This account can''t shop here' using errcode = 'PT403';
  end if;
  return new;
end $$;
create trigger cart_lines_refuse_blocked before insert or update on public.cart_lines
  for each row execute function private.refuse_blocked_bag();

create function private.refuse_blocked_order() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if private.is_blocked(new.user_id) then
    raise exception 'This account can''t shop here' using errcode = 'PT403';
  end if;
  return new;
end $$;
create trigger orders_refuse_blocked before insert on public.orders
  for each row execute function private.refuse_blocked_order();

-- Blocking frees any stock the account's bag is holding straight away, instead of leaving it
-- locked until the 30-minute holds run out. Runs once, when the block is made.
create function private.release_blocked_holds() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  delete from public.stock_holds h
  using public.carts c
  where h.kind = 'bag' and h.cart_id = c.id and c.owner_id = new.user_id;
  return new;
end $$;
create trigger account_blocks_release_holds after insert on public.account_blocks
  for each row execute function private.release_blocked_holds();

-- ─── Customers (owner) ───────────────────────────────────────────────────────────────────────
-- Built for thousands of shoppers: filtered, sorted and paged in the database. The list never
-- returns personal details: each customer is a short handle and a masked email, with their buying
-- figures. Search still matches full emails, names and phones, inside the database. Contact
-- details come only from admin_customer_contact, and every look is written to the audit log.
-- Signed-up shoppers only: never guests, never staff.
create function public.admin_customers(
  p_query text default null,
  p_filter text default 'all',
  p_sort text default 'newest',
  p_limit int default 50,
  p_offset int default 0,
  p_user uuid default null
)
returns table (
  user_id uuid,
  handle text,
  email_masked text,
  joined_at timestamptz,
  last_sign_in_at timestamptz,
  orders bigint,
  paid_orders bigint,
  spent_cents bigint,
  avg_order_cents bigint,
  first_paid_at timestamptz,
  last_order_at timestamptz,
  marketing_consent boolean,
  blocked_at timestamptz,
  block_reason text,
  total_count bigint
)
language plpgsql stable security definer set search_path = '' as $$
#variable_conflict use_column
declare
  q text := nullif(trim(coalesce(p_query, '')), '');
begin
  if not private.staff_can('{}') then
    raise exception 'Owners only' using errcode = 'PT403';
  end if;
  if p_filter not in ('all', 'buyers', 'repeat', 'no_orders', 'lapsed', 'marketing', 'blocked')
     or p_sort not in ('newest', 'spend', 'orders', 'recent') then
    raise exception 'Unknown filter or sort' using errcode = 'PT422';
  end if;
  return query
  with stats as (
    select
      o.user_id as uid,
      count(*) as orders,
      count(*) filter (where o.paid_at is not null) as paid_orders,
      coalesce(sum(o.total_cents) filter (where o.paid_at is not null), 0) as spent,
      min(o.paid_at) as first_paid,
      max(o.created_at) as last_order
    from public.orders o
    group by o.user_id
  ),
  base as (
    select
      u.id as uid,
      u.email::text as email,
      u.created_at as joined,
      u.last_sign_in_at as last_in,
      coalesce(p.marketing_consent, false) as consent,
      coalesce(st.orders, 0) as orders,
      coalesce(st.paid_orders, 0) as paid_orders,
      coalesce(st.spent, 0) as spent,
      st.first_paid,
      st.last_order,
      b.blocked_at as blocked,
      b.reason
    from auth.users u
    left join public.profiles p on p.user_id = u.id
    left join stats st on st.uid = u.id
    left join public.account_blocks b on b.user_id = u.id
    where not u.is_anonymous
      and not exists (select 1 from public.staff s where s.user_id = u.id)
      and (p_user is null or u.id = p_user)
      and (q is null or u.email ilike '%' || q || '%' or p.full_name ilike '%' || q || '%' or p.phone ilike '%' || q || '%')
      and case p_filter
        when 'buyers' then coalesce(st.paid_orders, 0) > 0
        when 'repeat' then coalesce(st.paid_orders, 0) > 1
        when 'no_orders' then coalesce(st.orders, 0) = 0
        when 'lapsed' then st.last_order < now() - interval '90 days'
        when 'marketing' then coalesce(p.marketing_consent, false)
        when 'blocked' then b.user_id is not null
        else true
      end
  )
  select
    base.uid,
    'C-' || upper(left(replace(base.uid::text, '-', ''), 6)),
    left(split_part(base.email, '@', 1), 1) || '•••@' || split_part(base.email, '@', 2),
    base.joined,
    base.last_in,
    base.orders,
    base.paid_orders,
    base.spent,
    case when base.paid_orders > 0 then base.spent / base.paid_orders else 0 end,
    base.first_paid,
    base.last_order,
    base.consent,
    base.blocked,
    base.reason,
    count(*) over ()
  from base
  order by
    case when p_sort = 'spend' then base.spent end desc nulls last,
    case when p_sort = 'orders' then base.paid_orders end desc nulls last,
    case when p_sort = 'recent' then base.last_order end desc nulls last,
    base.joined desc
  limit least(greatest(coalesce(p_limit, 50), 1), 200)
  offset greatest(coalesce(p_offset, 0), 0);
end $$;
revoke execute on function public.admin_customers(text, text, text, int, int, uuid) from public, anon;
grant execute on function public.admin_customers(text, text, text, int, int, uuid) to authenticated;

-- The headline figures for the customer page.
create function public.admin_customer_kpis()
returns table (
  customers bigint,
  buyers bigint,
  repeat_buyers bigint,
  new_this_month bigint,
  spent_cents bigint,
  blocked bigint,
  marketing bigint
)
language plpgsql stable security definer set search_path = '' as $$
#variable_conflict use_column
begin
  if not private.staff_can('{}') then
    raise exception 'Owners only' using errcode = 'PT403';
  end if;
  return query
  with people as (
    select u.id, u.created_at
    from auth.users u
    where not u.is_anonymous and not exists (select 1 from public.staff s where s.user_id = u.id)
  ),
  paid as (
    select o.user_id as uid, count(*) as n, sum(o.total_cents) as spent
    from public.orders o
    where o.paid_at is not null
    group by o.user_id
  )
  select
    (select count(*) from people),
    (select count(*) from paid where paid.uid in (select id from people)),
    (select count(*) from paid where paid.n > 1 and paid.uid in (select id from people)),
    (select count(*) from people where people.created_at >= date_trunc('month', now() at time zone 'Africa/Johannesburg') at time zone 'Africa/Johannesburg'),
    (select coalesce(sum(paid.spent), 0)::bigint from paid where paid.uid in (select id from people)),
    (select count(*) from public.account_blocks),
    (select count(*) from public.profiles p where p.marketing_consent and p.user_id in (select id from people));
end $$;
revoke execute on function public.admin_customer_kpis() from public, anon;
grant execute on function public.admin_customer_kpis() to authenticated;

-- One customer's contact details, only when the owner asks to see them, and every look is
-- recorded in the audit log (who, whose, when).
create function public.admin_customer_contact(p_user uuid)
returns table (email text, full_name text, phone text)
language plpgsql security definer set search_path = '' as $$
#variable_conflict use_column
begin
  if not private.staff_can('{}') then
    raise exception 'Owners only' using errcode = 'PT403';
  end if;
  insert into public.audit_log (actor, actor_role, action, table_name, row_key)
  values ((select auth.uid()), 'authenticated', 'VIEW_CONTACT', 'customers', p_user::text);
  return query
  select u.email::text, p.full_name, p.phone
  from auth.users u
  left join public.profiles p on p.user_id = u.id
  where u.id = p_user and not u.is_anonymous;
end $$;
revoke execute on function public.admin_customer_contact(uuid) from public, anon;
grant execute on function public.admin_customer_contact(uuid) to authenticated;

-- ─── Staff (owner) ───────────────────────────────────────────────────────────────────────────
create function public.admin_staff()
returns table (
  user_id uuid,
  email text,
  display_name text,
  role public.staff_role,
  active boolean,
  created_at timestamptz,
  last_sign_in_at timestamptz,
  has_authenticator boolean
)
language plpgsql stable security definer set search_path = '' as $$
#variable_conflict use_column
begin
  if not private.staff_can('{}') then
    raise exception 'Owners only' using errcode = 'PT403';
  end if;
  return query
  select
    s.user_id,
    u.email::text,
    s.display_name,
    s.role,
    s.active,
    s.created_at,
    u.last_sign_in_at,
    exists (select 1 from auth.mfa_factors f where f.user_id = s.user_id and f.status = 'verified')
  from public.staff s
  join auth.users u on u.id = s.user_id
  order by s.active desc, s.display_name;
end $$;
revoke execute on function public.admin_staff() from public, anon;
grant execute on function public.admin_staff() to authenticated;

-- Make an existing account staff, or re-activate and update a staff member. The person must have
-- an account first (signing in to the store once makes one); the admin never creates accounts.
create function public.admin_add_staff(p_email text, p_display_name text, p_role public.staff_role)
returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  uid uuid;
begin
  if not private.staff_can('{}') then
    raise exception 'Owners only' using errcode = 'PT403';
  end if;
  if char_length(trim(coalesce(p_display_name, ''))) not between 1 and 80 then
    raise exception 'A name is required' using errcode = 'PT422';
  end if;
  select u.id into uid
  from auth.users u
  where lower(u.email) = lower(trim(p_email)) and not u.is_anonymous;
  if uid is null then
    raise exception 'No account with that email' using errcode = 'PT404';
  end if;
  insert into public.staff (user_id, display_name, role, active)
  values (uid, trim(p_display_name), p_role, true)
  on conflict (user_id) do update
    set display_name = excluded.display_name, role = excluded.role, active = true;
  -- A new staff member can't keep shopping blocks; staff and blocks never mix.
  delete from public.account_blocks where user_id = uid;
  return uid;
end $$;
revoke execute on function public.admin_add_staff(text, text, public.staff_role) from public, anon;
grant execute on function public.admin_add_staff(text, text, public.staff_role) to authenticated;
