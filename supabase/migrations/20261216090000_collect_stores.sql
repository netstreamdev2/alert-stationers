-- Stores shoppers can collect from. The owner adds each one in the admin: where it is (a pin on the
-- map and its address), how to reach it, when it's open, and how collection works there (how soon an
-- order is ready, how long it's kept, what to bring). Shoppers read only active stores.
--
-- Hours are South African wall-clock times (Africa/Johannesburg has no daylight saving), one range
-- a day, Monday = 0. Collection hours are the opening hours unless the store sets its own.

alter table public.locations
  add column collects boolean not null default false,
  add column street text check (char_length(street) between 1 and 120),
  add column suburb text check (char_length(suburb) between 1 and 80),
  add column city text check (char_length(city) between 1 and 80),
  add column province text not null default 'KwaZulu-Natal' check (char_length(province) between 1 and 40),
  add column postal_code text check (postal_code ~ '^[0-9]{4}$'),
  add column lat double precision check (lat between -35 and -22),
  add column lng double precision check (lng between 16 and 33),
  add column phone text check (phone ~ '^\+27[0-9]{9}$'),
  add column collect_note text check (char_length(collect_note) between 1 and 400),
  add column ready_hours int check (ready_hours between 1 and 168),
  add column hold_days int check (hold_days between 1 and 60),
  add column collect_same_hours boolean not null default true,
  add constraint locations_pin check ((lat is null) = (lng is null)),
  -- A store offering collection must say where it is, how to reach it and how collection works.
  add constraint locations_collect_details check (
    not collects or (street is not null and city is not null and lat is not null and phone is not null
      and ready_hours is not null and hold_days is not null)
  );

comment on column public.locations.collects is 'Shoppers can choose this store to collect from.';
comment on column public.locations.ready_hours is 'Orders are usually ready to collect this many hours after payment.';
comment on column public.locations.hold_days is 'An order waits this many days to be collected.';
comment on column public.locations.collect_note is 'Where to go in the store and what to bring, shown to shoppers.';

create table public.location_hours (
  location_id uuid not null references public.locations (id) on delete cascade,
  kind text not null check (kind in ('open', 'collect')),
  weekday smallint not null check (weekday between 0 and 6),
  opens time not null,
  closes time not null check (closes > opens),
  primary key (location_id, kind, weekday)
);
comment on table public.location_hours is 'Opening and collection hours: one range a day, Monday = 0, South African time. A missing day is closed.';

create trigger location_hours_audit after insert or update or delete on public.location_hours
  for each row execute function private.audit_row('location_id,kind,weekday');

alter table public.location_hours enable row level security;
grant select on public.location_hours to anon, authenticated;
grant insert, update, delete on public.location_hours to authenticated;
create policy location_hours_read on public.location_hours for select to anon, authenticated
  using (exists (select 1 from public.locations l where l.id = location_id and (l.active or private.current_staff_role() is not null)));
create policy location_hours_staff_insert on public.location_hours for insert to authenticated with check (private.staff_can('{}'));
create policy location_hours_staff_update on public.location_hours for update to authenticated
  using (private.staff_can('{}')) with check (private.staff_can('{}'));
create policy location_hours_staff_delete on public.location_hours for delete to authenticated using (private.staff_can('{}'));

-- Saves a store and its hours together, so shoppers never see half an edit. Runs as the caller:
-- Row Level Security lets only the owner write, and every row change is audited.
-- p_store: { code, name, active, collects, street, suburb, city, province, postal_code, lat, lng, phone,
--            collect_note, ready_hours, hold_days, collect_same_hours }
-- p_hours: [{ kind: 'open' | 'collect', weekday: 0..6, opens: 'HH:MM', closes: 'HH:MM' }]
create function public.location_save(p_id uuid, p_store jsonb, p_hours jsonb)
returns uuid
language plpgsql security invoker set search_path = '' as $$
declare
  saved uuid;
  h jsonb;
  v_same boolean := coalesce((p_store ->> 'collect_same_hours')::boolean, true);
  v_collects boolean := coalesce((p_store ->> 'collects')::boolean, false);
begin
  if not private.staff_can('{}') then
    raise exception 'Only an MFA-verified owner can change stores' using errcode = 'PT403';
  end if;
  if jsonb_typeof(p_store) is distinct from 'object' or jsonb_typeof(p_hours) is distinct from 'array' or jsonb_array_length(p_hours) > 14 then
    raise exception 'Send the store and its hours' using errcode = 'PT422';
  end if;

  if p_id is null then
    insert into public.locations (code, name, kind, active, collects, street, suburb, city, province, postal_code, lat, lng,
      phone, collect_note, ready_hours, hold_days, collect_same_hours)
    values (p_store ->> 'code', p_store ->> 'name', 'store', coalesce((p_store ->> 'active')::boolean, true), v_collects,
      p_store ->> 'street', p_store ->> 'suburb', p_store ->> 'city', coalesce(p_store ->> 'province', 'KwaZulu-Natal'),
      p_store ->> 'postal_code', (p_store ->> 'lat')::double precision, (p_store ->> 'lng')::double precision,
      p_store ->> 'phone', p_store ->> 'collect_note', (p_store ->> 'ready_hours')::int, (p_store ->> 'hold_days')::int, v_same)
    returning id into saved;
  else
    update public.locations
    set code = p_store ->> 'code', name = p_store ->> 'name', active = coalesce((p_store ->> 'active')::boolean, true),
        collects = v_collects, street = p_store ->> 'street', suburb = p_store ->> 'suburb', city = p_store ->> 'city',
        province = coalesce(p_store ->> 'province', 'KwaZulu-Natal'), postal_code = p_store ->> 'postal_code',
        lat = (p_store ->> 'lat')::double precision, lng = (p_store ->> 'lng')::double precision, phone = p_store ->> 'phone',
        collect_note = p_store ->> 'collect_note', ready_hours = (p_store ->> 'ready_hours')::int,
        hold_days = (p_store ->> 'hold_days')::int, collect_same_hours = v_same
    where id = p_id and kind = 'store'
    returning id into saved;
    if saved is null then
      raise exception 'No such store' using errcode = 'PT404';
    end if;
  end if;

  delete from public.location_hours where location_id = saved;
  for h in select * from jsonb_array_elements(p_hours) loop
    if h ->> 'kind' = 'collect' and v_same then
      continue;
    end if;
    insert into public.location_hours (location_id, kind, weekday, opens, closes)
    values (saved, h ->> 'kind', (h ->> 'weekday')::smallint, (h ->> 'opens')::time, (h ->> 'closes')::time);
  end loop;

  if v_collects and not exists (
    select 1 from public.location_hours where location_id = saved and kind = case when v_same then 'open' else 'collect' end
  ) then
    raise exception 'A store offering collection needs at least one day when orders can be collected' using errcode = 'PT422';
  end if;
  -- Collection happens while the store is open.
  if not v_same and exists (
    select 1 from public.location_hours c
    where c.location_id = saved and c.kind = 'collect'
      and not exists (select 1 from public.location_hours o where o.location_id = saved and o.kind = 'open'
                      and o.weekday = c.weekday and o.opens <= c.opens and o.closes >= c.closes)
  ) then
    raise exception 'Collection hours must fall inside the opening hours' using errcode = 'PT422';
  end if;
  return saved;
end $$;

revoke all on function public.location_save(uuid, jsonb, jsonb) from public, anon;
grant execute on function public.location_save(uuid, jsonb, jsonb) to authenticated;
