-- Stock: the append-only movement log, the on-hand levels it maintains, and availability.
--
-- Stock only changes by appending a movement. A trigger keeps stock_levels.on_hand equal to the
-- sum of movements, in the same transaction, so the two can never disagree.
-- Available to sell online = on hand − active holds − the product's online buffer.

create type public.movement_kind as enum
  ('opening', 'receive', 'sale', 'return', 'adjust', 'stocktake', 'transfer_in', 'transfer_out');

create table public.stock_levels (
  variant_id uuid not null references public.variants (id) on delete restrict,
  location_id uuid not null references public.locations (id) on delete restrict,
  -- Can go negative only if a real-world sale outran our records (e.g. an in-store sale synced
  -- late). That is surfaced to staff as an error to fix with a stocktake; online sales can't
  -- cause it because every online unit is held first.
  on_hand int not null default 0,
  updated_at timestamptz not null default now(),
  primary key (variant_id, location_id)
);

create table public.stock_movements (
  id bigint generated always as identity primary key,
  variant_id uuid not null,
  location_id uuid not null,
  kind public.movement_kind not null,
  -- Signed: positive in, negative out.
  qty int not null check (qty <> 0),
  reference text not null check (char_length(reference) between 1 and 120),
  note text check (char_length(note) <= 500),
  actor uuid default auth.uid(),
  at timestamptz not null default now(),
  foreign key (variant_id) references public.variants (id) on delete restrict,
  foreign key (location_id) references public.locations (id) on delete restrict,
  check (
    (kind in ('opening', 'receive', 'return', 'transfer_in') and qty > 0)
    or (kind in ('sale', 'transfer_out') and qty < 0)
    or kind in ('adjust', 'stocktake')
  )
);
create index stock_movements_variant on public.stock_movements (variant_id, location_id, at desc);
create index stock_movements_at on public.stock_movements (at desc);
create trigger stock_movements_append_only before update or delete on public.stock_movements
  for each row execute function private.forbid_change();
revoke truncate on public.stock_movements from public, anon, authenticated, service_role;

create function private.apply_movement() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.stock_levels as l (variant_id, location_id, on_hand, updated_at)
  values (new.variant_id, new.location_id, new.qty, now())
  on conflict (variant_id, location_id)
    do update set on_hand = l.on_hand + excluded.on_hand, updated_at = now();
  return null;
end $$;
create trigger stock_movements_apply after insert on public.stock_movements
  for each row execute function private.apply_movement();

-- The single location that fulfils online orders. When the client confirms several stores, this
-- becomes an allocation rule; every caller already goes through it.
create function private.online_location() returns uuid
language sql stable security definer set search_path = '' as $$
  select id from public.locations where fulfils_online and active
$$;

-- ─── Access ──────────────────────────────────────────────────────────────────────────────────
-- Shoppers never read on-hand figures or movements: they get availability through
-- public.get_availability (stock migration below and bag migration).
alter table public.stock_levels enable row level security;
alter table public.stock_movements enable row level security;
grant select on public.stock_levels to authenticated;
grant select, insert on public.stock_movements to authenticated;

create policy stock_levels_staff_read on public.stock_levels for select to authenticated
  using (private.staff_can('{stock_manager,order_handler}'));
create policy stock_movements_staff_read on public.stock_movements for select to authenticated
  using (private.staff_can('{stock_manager,order_handler}'));
-- Stock managers record receipts, returns, adjustments and stocktakes. Sales are recorded by the
-- order functions, never by hand.
create policy stock_movements_staff_insert on public.stock_movements for insert to authenticated
  with check (
    private.staff_can('{stock_manager}')
    and kind in ('opening', 'receive', 'return', 'adjust', 'stocktake', 'transfer_in', 'transfer_out')
    and actor = (select auth.uid())
  );
