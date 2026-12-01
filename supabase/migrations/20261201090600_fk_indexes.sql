-- Covering indexes for foreign keys, so deletes and joins on the referenced side don't scan.
create index cart_lines_variant on public.cart_lines (variant_id);
create index content_documents_published on public.content_documents (key, published_version);
create index stock_levels_location on public.stock_levels (location_id);
create index stock_movements_location on public.stock_movements (location_id);
create index variant_admin_supplier on public.variant_admin (supplier_slug);
