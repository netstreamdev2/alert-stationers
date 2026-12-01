-- School lists: a school's stationery list for one grade, each line an exact SKU and quantity.
-- Shoppers read active lists; stock managers and content editors maintain them.

create table public.school_lists (
  slug public.slug primary key,
  school text not null check (char_length(school) between 1 and 120),
  grade text not null check (char_length(grade) between 1 and 40),
  position int not null default 0,
  active boolean not null default true,
  is_demo boolean not null default false,
  updated_at timestamptz not null default now()
);

create table public.school_list_items (
  list_slug public.slug not null references public.school_lists (slug) on update cascade on delete cascade,
  position int not null check (position >= 0),
  variant_id uuid not null references public.variants (id) on delete restrict,
  qty int not null check (qty between 1 and 99),
  primary key (list_slug, position),
  unique (list_slug, variant_id)
);
create index school_list_items_variant on public.school_list_items (variant_id);

create trigger school_lists_touch before update on public.school_lists
  for each row execute function private.touch_updated_at();
create trigger school_lists_audit after insert or update or delete on public.school_lists
  for each row execute function private.audit_row('slug');
create trigger school_list_items_audit after insert or update or delete on public.school_list_items
  for each row execute function private.audit_row('list_slug,position');

alter table public.school_lists enable row level security;
alter table public.school_list_items enable row level security;
grant select on public.school_lists, public.school_list_items to anon, authenticated;
grant insert, update, delete on public.school_lists, public.school_list_items to authenticated;

create policy school_lists_read on public.school_lists for select to anon, authenticated
  using (active or private.current_staff_role() is not null);
create policy school_list_items_read on public.school_list_items for select to anon, authenticated
  using (exists (select 1 from public.school_lists l where l.slug = list_slug
                 and (l.active or private.current_staff_role() is not null)));

create policy school_lists_staff_insert on public.school_lists for insert to authenticated
  with check (private.staff_can('{stock_manager,content_editor}'));
create policy school_lists_staff_update on public.school_lists for update to authenticated
  using (private.staff_can('{stock_manager,content_editor}')) with check (private.staff_can('{stock_manager,content_editor}'));
create policy school_lists_staff_delete on public.school_lists for delete to authenticated
  using (private.staff_can('{stock_manager,content_editor}'));
create policy school_list_items_staff_insert on public.school_list_items for insert to authenticated
  with check (private.staff_can('{stock_manager,content_editor}'));
create policy school_list_items_staff_update on public.school_list_items for update to authenticated
  using (private.staff_can('{stock_manager,content_editor}')) with check (private.staff_can('{stock_manager,content_editor}'));
create policy school_list_items_staff_delete on public.school_list_items for delete to authenticated
  using (private.staff_can('{stock_manager,content_editor}'));
