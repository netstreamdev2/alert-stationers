-- CMS: editable site copy and page layouts, with drafts, versions, publishing and media.
--
-- A document is one editable thing, keyed by kind: 'page:home', 'copy:site'.
-- * content_drafts: staff-only work in progress. Saving needs the revision you started from, so
--   two editors can't silently overwrite each other.
-- * content_versions: every published body, append-only. Rolling back publishes an old body as a
--   new version, so history only moves forward.
-- * content_documents: the public pointer to the live version. Web and app subscribe to it over
--   Realtime and fetch the new version when it changes. It holds no draft data, so subscribing
--   can't leak unpublished work.
--
-- Bodies are validated against the shared Zod schemas by the admin server before they reach these
-- functions, and parsed again by every reader, which falls back to defaults if a body is invalid.

create type public.content_kind as enum ('page', 'copy');

create table public.content_documents (
  key text primary key check (key ~ '^(page|copy):[a-z0-9]+(-[a-z0-9]+)*$' and char_length(key) <= 60),
  kind public.content_kind not null,
  published_version int,
  published_at timestamptz,
  created_at timestamptz not null default now(),
  check (split_part(key, ':', 1) = kind::text),
  check ((published_version is null) = (published_at is null))
);

create table public.content_versions (
  document_key text not null references public.content_documents (key) on delete restrict,
  version int not null check (version >= 1),
  body jsonb not null check (jsonb_typeof(body) = 'object' and octet_length(body::text) <= 262144),
  schema_version int not null check (schema_version >= 1),
  note text check (char_length(note) <= 200),
  created_by uuid,
  created_at timestamptz not null default now(),
  primary key (document_key, version)
);
create trigger content_versions_append_only before update or delete on public.content_versions
  for each row execute function private.forbid_change();
revoke truncate on public.content_versions from public, anon, authenticated, service_role;

alter table public.content_documents
  add foreign key (key, published_version) references public.content_versions (document_key, version)
  deferrable initially deferred;

create table public.content_drafts (
  document_key text primary key references public.content_documents (key) on delete cascade,
  body jsonb not null check (jsonb_typeof(body) = 'object' and octet_length(body::text) <= 262144),
  schema_version int not null check (schema_version >= 1),
  -- Bumped on every save; a save must name the revision it was based on.
  revision int not null default 1,
  updated_by uuid,
  updated_at timestamptz not null default now()
);

-- Uploaded images. The admin server re-encodes every upload (WebP/AVIF, metadata stripped)
-- before it's stored, so only those formats are accepted.
create table public.media_assets (
  id uuid primary key default gen_random_uuid(),
  path text not null unique check (path ~ '^media/[A-Za-z0-9/_.-]+\.(webp|avif)$' and path !~ '\.\.'),
  width int not null check (width between 1 and 8000),
  height int not null check (height between 1 and 8000),
  alt text not null check (char_length(alt) between 1 and 200),
  -- Where to keep in frame when a banner is cropped for a different screen, 0–1 from top left.
  focal_x numeric(4, 3) not null default 0.5 check (focal_x between 0 and 1),
  focal_y numeric(4, 3) not null default 0.5 check (focal_y between 0 and 1),
  created_by uuid default auth.uid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create trigger media_assets_touch before update on public.media_assets
  for each row execute function private.touch_updated_at();
create trigger media_assets_audit after insert or update or delete on public.media_assets
  for each row execute function private.audit_row('id');

-- ─── Editing functions ───────────────────────────────────────────────────────────────────────
create function private.require_editor() returns uuid
language plpgsql stable security definer set search_path = '' as $$
begin
  if not private.staff_can('{content_editor}') then
    raise exception 'Content editing needs an MFA-verified editor session' using errcode = 'PT403';
  end if;
  return (select auth.uid());
end $$;

-- Save a draft. p_expected_revision is the revision the editor loaded (0 for a new document).
-- Returns the new revision. Fails with PT409 if someone else saved in between.
create function public.cms_save_draft(p_key text, p_body jsonb, p_schema_version int, p_expected_revision int)
returns int
language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := private.require_editor();
  rev int;
begin
  insert into public.content_documents (key, kind)
  values (p_key, split_part(p_key, ':', 1)::public.content_kind)
  on conflict (key) do nothing;

  if p_expected_revision = 0 then
    insert into public.content_drafts (document_key, body, schema_version, updated_by)
    values (p_key, p_body, p_schema_version, uid)
    on conflict (document_key) do nothing
    returning revision into rev;
  else
    update public.content_drafts
    set body = p_body, schema_version = p_schema_version, revision = revision + 1,
        updated_by = uid, updated_at = now()
    where document_key = p_key and revision = p_expected_revision
    returning revision into rev;
  end if;

  if rev is null then
    raise exception 'Someone else saved this draft. Reload to see their changes.' using errcode = 'PT409';
  end if;
  return rev;
end $$;

-- Publish the draft exactly as the editor last saw it (p_expected_revision). Returns the version.
create function public.cms_publish(p_key text, p_expected_revision int, p_note text default null)
returns int
language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := private.require_editor();
  d public.content_drafts;
  v int;
begin
  select * into d from public.content_drafts where document_key = p_key for update;
  if not found then
    raise exception 'Nothing to publish' using errcode = 'PT404';
  end if;
  if d.revision <> p_expected_revision then
    raise exception 'The draft changed since you previewed it. Review it again before publishing.'
      using errcode = 'PT409';
  end if;

  perform 1 from public.content_documents where key = p_key for update;
  select coalesce(max(version), 0) + 1 into v from public.content_versions where document_key = p_key;

  insert into public.content_versions (document_key, version, body, schema_version, note, created_by)
  values (p_key, v, d.body, d.schema_version, p_note, uid);
  update public.content_documents set published_version = v, published_at = now() where key = p_key;

  perform private.audit_event('publish', 'content_documents', p_key,
    jsonb_build_object('version', v, 'draft_revision', d.revision, 'note', p_note));
  return v;
end $$;

-- Roll back: publish an earlier version's body as a new version, and reset the draft to it.
create function public.cms_restore(p_key text, p_version int)
returns int
language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := private.require_editor();
  src public.content_versions;
  v int;
begin
  perform 1 from public.content_documents where key = p_key for update;
  select * into src from public.content_versions where document_key = p_key and version = p_version;
  if not found then
    raise exception 'No such version' using errcode = 'PT404';
  end if;
  select max(version) + 1 into v from public.content_versions where document_key = p_key;

  insert into public.content_versions (document_key, version, body, schema_version, note, created_by)
  values (p_key, v, src.body, src.schema_version, format('Restored version %s', p_version), uid);
  update public.content_documents set published_version = v, published_at = now() where key = p_key;
  update public.content_drafts
  set body = src.body, schema_version = src.schema_version, revision = revision + 1,
      updated_by = uid, updated_at = now()
  where document_key = p_key;

  perform private.audit_event('restore', 'content_documents', p_key,
    jsonb_build_object('version', v, 'restored_from', p_version));
  return v;
end $$;

revoke execute on function public.cms_save_draft(text, jsonb, int, int) from public;
revoke execute on function public.cms_publish(text, int, text) from public;
revoke execute on function public.cms_restore(text, int) from public;
grant execute on function public.cms_save_draft(text, jsonb, int, int) to authenticated;
grant execute on function public.cms_publish(text, int, text) to authenticated;
grant execute on function public.cms_restore(text, int) to authenticated;

-- ─── Access ──────────────────────────────────────────────────────────────────────────────────
alter table public.content_documents enable row level security;
alter table public.content_versions enable row level security;
alter table public.content_drafts enable row level security;
alter table public.media_assets enable row level security;

grant select on public.content_documents, public.content_versions, public.media_assets to anon, authenticated;
grant select on public.content_drafts to authenticated;
grant insert, update, delete on public.media_assets to authenticated;

create policy content_documents_read on public.content_documents for select to anon, authenticated
  using (true);
-- Shoppers read only live versions; editors read the whole history.
create policy content_versions_read on public.content_versions for select to anon, authenticated
  using (
    exists (select 1 from public.content_documents d
            where d.key = document_key and d.published_version = version)
    or private.staff_can('{content_editor}')
  );
create policy content_drafts_editor_read on public.content_drafts for select to authenticated
  using (private.staff_can('{content_editor}'));
create policy media_read on public.media_assets for select to anon, authenticated using (true);
create policy media_editor_write on public.media_assets for all to authenticated
  using (private.staff_can('{content_editor}')) with check (private.staff_can('{content_editor}'));

-- ─── Storage ─────────────────────────────────────────────────────────────────────────────────
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('media', 'media', true, 5242880, array['image/webp', 'image/avif'])
on conflict (id) do nothing;

create policy media_objects_editor_read on storage.objects for select to authenticated
  using (bucket_id = 'media' and private.staff_can('{content_editor}'));
create policy media_objects_editor_insert on storage.objects for insert to authenticated
  with check (bucket_id = 'media' and private.staff_can('{content_editor}'));
create policy media_objects_editor_update on storage.objects for update to authenticated
  using (bucket_id = 'media' and private.staff_can('{content_editor}'))
  with check (bucket_id = 'media' and private.staff_can('{content_editor}'));
create policy media_objects_editor_delete on storage.objects for delete to authenticated
  using (bucket_id = 'media' and private.staff_can('{content_editor}'));

-- ─── Realtime ────────────────────────────────────────────────────────────────────────────────
-- Publishing bumps content_documents; a bag change bumps carts.updated_at. Clients listen and
-- refetch, so web and app update without a reload. Realtime applies the RLS policies above.
alter publication supabase_realtime add table public.content_documents, public.carts;
