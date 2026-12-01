-- Merchandising order: where a product sits on its shelves (lowest first). Staff-controlled.
alter table public.products add column position int not null default 0;
create index products_position on public.products (position, slug) where status = 'active';
