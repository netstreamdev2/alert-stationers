-- "for all" write policies also apply to SELECT, so every read evaluated two permissive policies.
-- Split them into insert/update/delete so reads only check the read policy.

do $$
declare
  t record;
begin
  for t in
    select * from (values
      ('locations', 'locations_write', '{}'),
      ('categories', 'categories_write', '{}'),
      ('subcategories', 'subcategories_write', '{}'),
      ('products', 'products_write', '{stock_manager}'),
      ('variants', 'variants_write', '{stock_manager}'),
      ('media_assets', 'media_editor_write', '{content_editor}')
    ) as x(tbl, pol, roles)
  loop
    execute format('drop policy %I on public.%I', t.pol, t.tbl);
    execute format(
      'create policy %I on public.%I for insert to authenticated with check (private.staff_can(%L))',
      t.tbl || '_staff_insert', t.tbl, t.roles);
    execute format(
      'create policy %I on public.%I for update to authenticated using (private.staff_can(%L)) with check (private.staff_can(%L))',
      t.tbl || '_staff_update', t.tbl, t.roles, t.roles);
    execute format(
      'create policy %I on public.%I for delete to authenticated using (private.staff_can(%L))',
      t.tbl || '_staff_delete', t.tbl, t.roles);
  end loop;
end $$;
