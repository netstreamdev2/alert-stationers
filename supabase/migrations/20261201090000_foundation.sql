-- Foundation: private helpers, staff roles, the audit log, shop settings and rate limiting.
--
-- Security model (applies to every later migration):
-- * Every table has Row Level Security on, and nothing is granted by default. Each table grants
--   exactly what it needs, and its policies decide which rows.
-- * Staff powers need an active staff row AND a session that passed MFA (aal2).
-- * Anything that changes stock, bags, orders or published content goes through a
--   SECURITY DEFINER function with `search_path = ''`. Clients never write those tables directly.
-- * Business outcomes (not enough stock) are returned as data. Errors use PostgREST's PTxxx
--   SQLSTATEs, so the HTTP status matches: PT401, PT403, PT404, PT409, PT422, PT429.

-- ─── Lock down defaults ──────────────────────────────────────────────────────────────────────
-- Supabase grants new public tables and functions to anon/authenticated by default. Revoke that,
-- so a table or function forgotten in a later migration is unreachable rather than wide open.
alter default privileges in schema public revoke all on tables from anon, authenticated;
alter default privileges in schema public revoke all on sequences from anon, authenticated;
alter default privileges in schema public revoke execute on functions from public, anon, authenticated;

create schema if not exists private;
revoke all on schema private from public;
-- RLS policies run as the caller, so callers need to reach the helper functions they use.
-- `private` is not exposed through the API, and each function is granted individually.
grant usage on schema private to anon, authenticated;
alter default privileges in schema private revoke execute on functions from public, anon, authenticated;

-- ─── Shared helpers ──────────────────────────────────────────────────────────────────────────
create function private.touch_updated_at() returns trigger
language plpgsql set search_path = '' as $$
begin
  new.updated_at := now();
  return new;
end $$;

-- Append-only tables (audit log, stock movements, content versions) refuse UPDATE and DELETE,
-- whoever asks. Corrections are new rows.
create function private.forbid_change() returns trigger
language plpgsql set search_path = '' as $$
begin
  raise exception '% is append-only', tg_table_name using errcode = 'PT403';
end $$;

-- ─── Staff ───────────────────────────────────────────────────────────────────────────────────
create type public.staff_role as enum ('owner', 'content_editor', 'stock_manager', 'order_handler');

create table public.staff (
  user_id uuid primary key references auth.users (id) on delete cascade,
  display_name text not null check (char_length(display_name) between 1 and 80),
  role public.staff_role not null,
  active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create trigger staff_touch before update on public.staff
  for each row execute function private.touch_updated_at();

-- The caller's staff role, or null. Null unless the account is active staff AND this session
-- passed MFA: a stolen password alone never unlocks staff powers.
create function private.current_staff_role() returns public.staff_role
language sql stable security definer set search_path = '' as $$
  select s.role
  from public.staff s
  where s.user_id = (select auth.uid())
    and s.active
    and coalesce((select auth.jwt()) ->> 'aal', '') = 'aal2'
$$;

-- True when the caller is MFA-verified active staff holding one of `roles`. Owners hold every role.
create function private.staff_can(roles public.staff_role[]) returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce(r = 'owner' or r = any (roles), false)
  from (select private.current_staff_role() as r) s
$$;

grant execute on function private.current_staff_role() to anon, authenticated;
grant execute on function private.staff_can(public.staff_role[]) to anon, authenticated;

alter table public.staff enable row level security;
grant select, insert, update, delete on public.staff to authenticated;
-- Staff can see who their colleagues are; only owners manage staff.
create policy staff_read on public.staff for select to authenticated
  using (private.current_staff_role() is not null);
create policy staff_owner_insert on public.staff for insert to authenticated
  with check (private.staff_can('{}'));
create policy staff_owner_update on public.staff for update to authenticated
  using (private.staff_can('{}')) with check (private.staff_can('{}'));
create policy staff_owner_delete on public.staff for delete to authenticated
  using (private.staff_can('{}'));

-- ─── Audit log ───────────────────────────────────────────────────────────────────────────────
create table public.audit_log (
  id bigint generated always as identity primary key,
  at timestamptz not null default now(),
  actor uuid,
  -- 'authenticated', 'service_role', or the database role for migrations and jobs.
  actor_role text not null,
  action text not null,
  table_name text,
  row_key text,
  old_row jsonb,
  new_row jsonb
);
create index audit_log_at on public.audit_log (at desc);
create index audit_log_actor on public.audit_log (actor, at desc);
create trigger audit_log_append_only before update or delete on public.audit_log
  for each row execute function private.forbid_change();
revoke truncate on public.audit_log from public, anon, authenticated, service_role;

alter table public.audit_log enable row level security;
grant select on public.audit_log to authenticated;
create policy audit_owner_read on public.audit_log for select to authenticated
  using (private.staff_can('{}'));

-- Who is acting: the signed-in user, or the API role (service_role for server jobs).
create function private.actor_role() returns text
language sql stable set search_path = '' as $$
  select coalesce(nullif(current_setting('request.jwt.claim.role', true), ''),
                  (select auth.jwt()) ->> 'role',
                  current_user::text)
$$;

-- Row trigger: records every write to the tables it's attached to.
-- TG_ARGV[0] names the key column(s) to record, comma separated.
create function private.audit_row() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  old_j jsonb := case when tg_op in ('UPDATE', 'DELETE') then to_jsonb(old) end;
  new_j jsonb := case when tg_op in ('INSERT', 'UPDATE') then to_jsonb(new) end;
  key_cols text[] := string_to_array(coalesce(tg_argv[0], 'id'), ',');
  src jsonb := coalesce(new_j, old_j);
begin
  if tg_op = 'UPDATE' and old_j = new_j then
    return null;
  end if;
  insert into public.audit_log (actor, actor_role, action, table_name, row_key, old_row, new_row)
  values (
    (select auth.uid()),
    private.actor_role(),
    lower(tg_op),
    tg_table_name,
    (select string_agg(src ->> c, '/') from unnest(key_cols) c),
    old_j,
    new_j
  );
  return null;
end $$;

-- Functions that change things outside a table trigger (publishing, stock adjustments) log here.
create function private.audit_event(p_action text, p_table text, p_key text, p_detail jsonb)
returns void
language sql security definer set search_path = '' as $$
  insert into public.audit_log (actor, actor_role, action, table_name, row_key, new_row)
  values ((select auth.uid()), private.actor_role(), p_action, p_table, p_key, p_detail)
$$;

create trigger staff_audit after insert or update or delete on public.staff
  for each row execute function private.audit_row('user_id');

-- ─── Shop settings ───────────────────────────────────────────────────────────────────────────
-- One row. Every limit the bag and checkout enforce lives here, so the owner can tune them
-- without a deploy. The defaults are starting points to confirm with the client.
create table public.shop_settings (
  id boolean primary key default true check (id),
  bag_hold_minutes int not null default 30 check (bag_hold_minutes between 5 and 120),
  -- Most units of one item a single bag may hold, unless the product sets its own limit.
  default_max_per_item int not null default 30 check (default_max_per_item between 1 and 999),
  -- Most units in total one bag may hold: guests (anonymous sessions) and signed-in accounts.
  max_bag_units_guest int not null default 150 check (max_bag_units_guest between 1 and 2000),
  max_bag_units_account int not null default 300 check (max_bag_units_account between 1 and 5000),
  max_bag_lines int not null default 60 check (max_bag_lines between 1 and 200),
  -- Bag operations per account per minute.
  bag_ops_per_minute int not null default 60 check (bag_ops_per_minute between 10 and 600),
  updated_at timestamptz not null default now(),
  check (max_bag_units_guest <= max_bag_units_account)
);
insert into public.shop_settings default values;
create trigger shop_settings_touch before update on public.shop_settings
  for each row execute function private.touch_updated_at();
create trigger shop_settings_audit after update on public.shop_settings
  for each row execute function private.audit_row('id');

alter table public.shop_settings enable row level security;
grant select on public.shop_settings to anon, authenticated;
grant update on public.shop_settings to authenticated;
create policy settings_read on public.shop_settings for select to anon, authenticated using (true);
create policy settings_owner_update on public.shop_settings for update to authenticated
  using (private.staff_can('{}')) with check (private.staff_can('{}'));

-- ─── Rate limiting ───────────────────────────────────────────────────────────────────────────
-- A fixed-window counter per key, e.g. 'bag:<user id>'. IP and device limits are enforced at the
-- API edge, which is the layer that can see them; this one can't be bypassed by calling the
-- database API directly.
create table private.rate_windows (
  key text primary key,
  window_start timestamptz not null,
  hits int not null
);

create function private.rate_limit(p_key text, p_max int, p_window interval) returns void
language plpgsql security definer set search_path = '' as $$
declare
  n int;
begin
  insert into private.rate_windows as w (key, window_start, hits)
  values (p_key, now(), 1)
  on conflict (key) do update
    set hits = case when w.window_start <= now() - p_window then 1 else w.hits + 1 end,
        window_start = case when w.window_start <= now() - p_window then now() else w.window_start end
  returning hits into n;
  if n > p_max then
    raise exception 'Too many requests. Try again in a minute.' using errcode = 'PT429';
  end if;
end $$;
