-- Catalogue: locations, categories, products and their sellable variants (SKUs).
--
-- Shoppers can read active products. Cost prices, suppliers, bin locations and reorder points
-- live in separate staff-only tables, so no query a shopper can make, and no Realtime feed,
-- can ever return them.

-- Paths to our own images: relative, no traversal, no other origins.
create domain public.asset_path as text
  check (value ~ '^/?[A-Za-z0-9][A-Za-z0-9/_.-]*$' and value !~ '\.\.' and char_length(value) <= 300);
create domain public.slug as text
  check (value ~ '^[a-z0-9]+(-[a-z0-9]+)*$' and char_length(value) <= 80);

-- ─── Locations ───────────────────────────────────────────────────────────────────────────────
-- Stock is held per location from day one. How many stores there are, and which fulfil online
-- orders, is still an open client question, so for now exactly one location fulfils online.
create type public.location_kind as enum ('store', 'warehouse');

create table public.locations (
  id uuid primary key default gen_random_uuid(),
  code text not null unique check (code ~ '^[A-Z0-9-]{2,16}$'),
  name text not null check (char_length(name) between 1 and 80),
  kind public.location_kind not null,
  fulfils_online boolean not null default false,
  active boolean not null default true,
  is_demo boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create unique index locations_one_online on public.locations (fulfils_online)
  where fulfils_online and active;

-- ─── Categories ──────────────────────────────────────────────────────────────────────────────
create table public.categories (
  slug public.slug primary key,
  name text not null check (char_length(name) between 1 and 60),
  blurb text not null default '' check (char_length(blurb) <= 300),
  position int not null default 0,
  active boolean not null default true,
  updated_at timestamptz not null default now()
);

create table public.subcategories (
  category_slug public.slug not null references public.categories (slug) on update cascade,
  slug public.slug not null,
  name text not null check (char_length(name) between 1 and 60),
  position int not null default 0,
  updated_at timestamptz not null default now(),
  primary key (category_slug, slug)
);

-- ─── Products and variants ───────────────────────────────────────────────────────────────────
create type public.product_status as enum ('draft', 'active', 'archived');
create type public.option_kind as enum ('colour', 'pack');

create table public.products (
  id uuid primary key default gen_random_uuid(),
  slug public.slug not null unique,
  name text not null check (char_length(name) between 1 and 160),
  brand text not null check (char_length(brand) between 1 and 80),
  category_slug public.slug not null,
  subcategory_slug public.slug not null,
  description text not null default '' check (char_length(description) <= 4000),
  specs jsonb not null default '[]' check (jsonb_typeof(specs) = 'array'),
  -- Money is integer cents, VAT inclusive.
  price_cents int not null check (price_cents > 0),
  special_price_cents int check (special_price_cents > 0 and special_price_cents < price_cents),
  special_starts_at timestamptz,
  special_ends_at timestamptz,
  bulk_min_qty int check (bulk_min_qty >= 2),
  bulk_price_cents int check (bulk_price_cents > 0 and bulk_price_cents < price_cents),
  option_kind public.option_kind,
  tags text[] not null default '{}' check (cardinality(tags) <= 12),
  -- Most units of this item one bag may hold. Null uses the shop default.
  max_per_bag int check (max_per_bag between 1 and 999),
  -- Units kept back from online sale, to absorb in-store sales not yet synced and miscounts.
  online_buffer int not null default 0 check (online_buffer between 0 and 9999),
  weight_grams int check (weight_grams > 0),
  dimensions_mm jsonb check (dimensions_mm is null or jsonb_typeof(dimensions_mm) = 'object'),
  image public.asset_path,
  gallery public.asset_path[] not null default '{}' check (cardinality(gallery) <= 12),
  status public.product_status not null default 'draft',
  is_demo boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  foreign key (category_slug, subcategory_slug)
    references public.subcategories (category_slug, slug) on update cascade,
  check (special_price_cents is not null or (special_starts_at is null and special_ends_at is null)),
  check (special_starts_at is null or special_ends_at is null or special_ends_at > special_starts_at),
  check ((bulk_min_qty is null) = (bulk_price_cents is null))
);
create index products_category on public.products (category_slug, subcategory_slug) where status = 'active';

-- The unit that's stocked and sold. A product without options has exactly one variant whose
-- option_key is null.
create table public.variants (
  id uuid primary key default gen_random_uuid(),
  product_id uuid not null references public.products (id) on delete restrict,
  sku text not null unique check (sku ~ '^[A-Z0-9][A-Z0-9-]{2,39}$'),
  barcode text unique check (barcode ~ '^[0-9]{8,14}$'),
  option_key text check (option_key ~ '^[a-z0-9]+(-[a-z0-9]+)*$' and char_length(option_key) <= 40),
  option_label text check (char_length(option_label) between 1 and 60),
  swatch text check (swatch ~ '^#[0-9a-fA-F]{6}$'),
  -- Overrides the product price, e.g. for pack sizes.
  price_cents int check (price_cents > 0),
  image public.asset_path,
  position int not null default 0,
  active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique nulls not distinct (product_id, option_key),
  check ((option_key is null) = (option_label is null))
);
create index variants_product on public.variants (product_id);

-- ─── Staff-only catalogue data ───────────────────────────────────────────────────────────────
create table public.suppliers (
  slug public.slug primary key,
  name text not null check (char_length(name) between 1 and 120),
  lead_time_days int not null check (lead_time_days between 0 and 365),
  contact_email text check (contact_email ~ '^[^@\s]+@[^@\s]+\.[^@\s]+$'),
  is_demo boolean not null default false,
  updated_at timestamptz not null default now()
);

create table public.variant_admin (
  variant_id uuid primary key references public.variants (id) on delete cascade,
  -- Supplier cost, excluding VAT.
  cost_price_cents int check (cost_price_cents > 0),
  supplier_slug public.slug references public.suppliers (slug) on update cascade,
  bin_location text check (char_length(bin_location) <= 20),
  reorder_point int not null default 0 check (reorder_point >= 0),
  reorder_qty int not null default 0 check (reorder_qty >= 0),
  updated_at timestamptz not null default now()
);

-- ─── Triggers ────────────────────────────────────────────────────────────────────────────────
create trigger locations_touch before update on public.locations for each row execute function private.touch_updated_at();
create trigger categories_touch before update on public.categories for each row execute function private.touch_updated_at();
create trigger subcategories_touch before update on public.subcategories for each row execute function private.touch_updated_at();
create trigger products_touch before update on public.products for each row execute function private.touch_updated_at();
create trigger variants_touch before update on public.variants for each row execute function private.touch_updated_at();
create trigger suppliers_touch before update on public.suppliers for each row execute function private.touch_updated_at();
create trigger variant_admin_touch before update on public.variant_admin for each row execute function private.touch_updated_at();

create trigger locations_audit after insert or update or delete on public.locations for each row execute function private.audit_row('id');
create trigger categories_audit after insert or update or delete on public.categories for each row execute function private.audit_row('slug');
create trigger subcategories_audit after insert or update or delete on public.subcategories for each row execute function private.audit_row('category_slug,slug');
create trigger products_audit after insert or update or delete on public.products for each row execute function private.audit_row('id');
create trigger variants_audit after insert or update or delete on public.variants for each row execute function private.audit_row('id');
create trigger suppliers_audit after insert or update or delete on public.suppliers for each row execute function private.audit_row('slug');
create trigger variant_admin_audit after insert or update or delete on public.variant_admin for each row execute function private.audit_row('variant_id');

-- ─── Access ──────────────────────────────────────────────────────────────────────────────────
alter table public.locations enable row level security;
alter table public.categories enable row level security;
alter table public.subcategories enable row level security;
alter table public.products enable row level security;
alter table public.variants enable row level security;
alter table public.suppliers enable row level security;
alter table public.variant_admin enable row level security;

grant select on public.locations, public.categories, public.subcategories, public.products, public.variants
  to anon, authenticated;
grant insert, update, delete on public.locations, public.categories, public.subcategories, public.products,
  public.variants to authenticated;
grant select, insert, update, delete on public.suppliers, public.variant_admin to authenticated;

-- Shoppers see what's on sale; staff see everything.
create policy locations_read on public.locations for select to anon, authenticated
  using (active or private.current_staff_role() is not null);
create policy categories_read on public.categories for select to anon, authenticated
  using (active or private.current_staff_role() is not null);
create policy subcategories_read on public.subcategories for select to anon, authenticated using (true);
create policy products_read on public.products for select to anon, authenticated
  using (status = 'active' or private.current_staff_role() is not null);
create policy variants_read on public.variants for select to anon, authenticated
  using (
    private.current_staff_role() is not null
    or (active and exists (select 1 from public.products p where p.id = product_id and p.status = 'active'))
  );

-- Catalogue edits: stock managers (products, variants) and the owner (locations, categories).
create policy locations_write on public.locations for all to authenticated
  using (private.staff_can('{}')) with check (private.staff_can('{}'));
create policy categories_write on public.categories for all to authenticated
  using (private.staff_can('{}')) with check (private.staff_can('{}'));
create policy subcategories_write on public.subcategories for all to authenticated
  using (private.staff_can('{}')) with check (private.staff_can('{}'));
create policy products_write on public.products for all to authenticated
  using (private.staff_can('{stock_manager}')) with check (private.staff_can('{stock_manager}'));
create policy variants_write on public.variants for all to authenticated
  using (private.staff_can('{stock_manager}')) with check (private.staff_can('{stock_manager}'));
create policy suppliers_staff on public.suppliers for all to authenticated
  using (private.staff_can('{stock_manager}')) with check (private.staff_can('{stock_manager}'));
create policy variant_admin_staff on public.variant_admin for all to authenticated
  using (private.staff_can('{stock_manager}')) with check (private.staff_can('{stock_manager}'));
