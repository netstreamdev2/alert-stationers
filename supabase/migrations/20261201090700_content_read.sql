-- The live version of a content document in one call. SECURITY INVOKER: the caller's RLS applies,
-- so shoppers only ever reach published versions.
create function public.content_published(p_key text)
returns table (version int, body jsonb, schema_version int, published_at timestamptz)
language sql stable security invoker set search_path = '' as $$
  select v.version, v.body, v.schema_version, d.published_at
  from public.content_documents d
  join public.content_versions v on v.document_key = d.key and v.version = d.published_version
  where d.key = p_key
$$;
revoke execute on function public.content_published(text) from public;
grant execute on function public.content_published(text) to anon, authenticated;
