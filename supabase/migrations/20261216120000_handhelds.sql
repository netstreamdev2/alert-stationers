-- Who is set up on which shared handheld (Alert Picker). Staff add themselves with a full sign-in and
-- then use a PIN; only an owner can take someone off, from the admin. Taking them off ends the session
-- that handheld holds, and the handheld deletes their PIN as soon as it hears.

create table public.handheld_people (
  id bigint generated always as identity primary key,
  -- Made up by the handheld the first time it's used, and kept in its keystore.
  device_id uuid not null,
  device_name text not null check (char_length(device_name) between 1 and 60),
  user_id uuid not null references public.staff (user_id) on delete cascade,
  session_id uuid,
  added_at timestamptz not null default now(),
  opened_at timestamptz not null default now(),
  removed_at timestamptz,
  unique (device_id, user_id)
);
create index handheld_people_user on public.handheld_people (user_id);

alter table public.handheld_people enable row level security;
-- session_id is for the database only.
grant select (id, device_id, device_name, user_id, added_at, opened_at, removed_at) on public.handheld_people to authenticated;
create policy handheld_people_read on public.handheld_people for select to authenticated
  using (private.staff_can('{}') or (user_id = (select auth.uid()) and private.current_staff_role() is not null));
alter publication supabase_realtime add table public.handheld_people;

create function private.jwt_session_id() returns uuid
language sql stable set search_path = '' as $$
  select nullif((select auth.jwt()) ->> 'session_id', '')::uuid
$$;

-- Finishing "Add me", after the emailed code and the authenticator. Someone taken off before can be
-- added back this way while they're still on the staff list.
create function public.handheld_join(p_device uuid, p_name text) returns void
language plpgsql security definer set search_path = '' as $$
declare
  me uuid := (select auth.uid());
  label text := left(coalesce(nullif(trim(p_name), ''), 'Handheld'), 60);
begin
  if private.current_staff_role() is null then
    raise exception 'Staff only' using errcode = 'PT403';
  end if;
  if p_device is null then
    raise exception 'Which handheld?' using errcode = 'PT422';
  end if;
  insert into public.handheld_people (device_id, device_name, user_id, session_id)
  values (p_device, label, me, private.jwt_session_id())
  on conflict (device_id, user_id) do update
    set device_name = excluded.device_name, session_id = excluded.session_id,
        added_at = now(), opened_at = now(), removed_at = null;
  perform private.audit_event('handheld_join', 'handheld_people', me::text, jsonb_build_object('handheld', label));
end $$;

-- Opening it with the PIN. here: may this person still use it? removed: everyone an owner has taken
-- off it, so their names and PINs go from the device too.
create function public.handheld_open(p_device uuid, p_name text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  me uuid := (select auth.uid());
  gone timestamptz;
begin
  if private.current_staff_role() is null then
    raise exception 'Staff only' using errcode = 'PT403';
  end if;
  if p_device is null then
    raise exception 'Which handheld?' using errcode = 'PT422';
  end if;
  select removed_at into gone from public.handheld_people where device_id = p_device and user_id = me for update;
  if not found then
    -- Set up before handhelds were recorded.
    perform public.handheld_join(p_device, p_name);
  elsif gone is null then
    update public.handheld_people set opened_at = now(), session_id = private.jwt_session_id()
    where device_id = p_device and user_id = me;
  end if;
  return jsonb_build_object(
    'here', gone is null,
    'removed', coalesce(
      (select jsonb_agg(user_id) from public.handheld_people where device_id = p_device and removed_at is not null), '[]'::jsonb)
  );
end $$;

create function public.handheld_remove(p_id bigint) returns void
language plpgsql security definer set search_path = '' as $$
declare
  h public.handheld_people;
begin
  if not private.staff_can('{}') then
    raise exception 'Owners only' using errcode = 'PT403';
  end if;
  update public.handheld_people set removed_at = now() where id = p_id and removed_at is null returning * into h;
  if not found then
    raise exception 'They''re already off that handheld' using errcode = 'PT404';
  end if;
  -- Their sign-in on that handheld, and only that one.
  delete from auth.sessions where id = h.session_id and user_id = h.user_id;
  perform private.audit_event('handheld_remove', 'handheld_people', h.user_id::text, jsonb_build_object('handheld', h.device_name));
end $$;

revoke execute on function private.jwt_session_id() from public, anon, authenticated;
revoke execute on function public.handheld_join(uuid, text), public.handheld_open(uuid, text), public.handheld_remove(bigint)
  from public, anon;
grant execute on function public.handheld_join(uuid, text), public.handheld_open(uuid, text), public.handheld_remove(bigint)
  to authenticated;
