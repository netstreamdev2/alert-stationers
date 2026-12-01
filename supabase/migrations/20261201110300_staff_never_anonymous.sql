-- Guests (anonymous sessions) share the `authenticated` role with real accounts. Every staff policy
-- already needs a staff row and MFA, which a guest can't have; this makes that explicit twice over.

-- 1. The staff check refuses anonymous sessions outright.
create or replace function private.current_staff_role() returns public.staff_role
language sql stable security definer set search_path = '' as $$
  select s.role
  from public.staff s
  where s.user_id = (select auth.uid())
    and s.active
    and coalesce((select auth.jwt()) ->> 'aal', '') = 'aal2'
    and not coalesce(((select auth.jwt()) ->> 'is_anonymous')::boolean, false)
$$;

-- 2. A guest account can never be given a staff role.
create function private.staff_not_anonymous() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if exists (select 1 from auth.users u where u.id = new.user_id and u.is_anonymous) then
    raise exception 'A guest account cannot be staff' using errcode = 'PT422';
  end if;
  return new;
end $$;
create trigger staff_not_anonymous before insert or update of user_id on public.staff
  for each row execute function private.staff_not_anonymous();
