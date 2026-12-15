import { formatRand } from "@alert/core/money";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ActionForm } from "@/components/action-form";
import { Checkbox, Field, Input, Page, Row, Section, Status } from "@/components/form";
import { requireStaff } from "@/lib/staff";
import { staffDb } from "@/lib/supabase/server";
import { addItem, saveItem, saveList } from "../actions";

export const metadata = { title: "School list" };

export default async function SchoolListPage({ params }: { params: Promise<{ slug: string }> }) {
  await requireStaff(["stock_manager", "content_editor"]);
  const { slug } = await params;
  if (!/^[a-z0-9]+(-[a-z0-9]+)*$/.test(slug)) notFound();
  const db = await staffDb();
  const { data: list } = await db
    .from("school_lists")
    .select("slug, school, grade, position, active, school_list_items(position, qty, variant_id, variants(sku, option_label, price_cents, active, products(name, price_cents, status)))")
    .eq("slug", slug)
    .maybeSingle();
  if (!list) notFound();
  const items = [...list.school_list_items].sort((a, b) => a.position - b.position);
  const total = items.reduce((n, i) => n + i.qty * (i.variants?.price_cents ?? i.variants?.products?.price_cents ?? 0), 0);

  return (
    <Page>
      <Link href="/school-lists" className="text-[13px] font-semibold text-muted hover:text-ink">
        ← School lists
      </Link>
      <header className="mt-3">
        <p className="text-[13px] font-bold text-pink">School list</p>
        <h1 className="type-display mt-1 text-[1.9rem] font-extrabold leading-tight">
          {list.school}, {list.grade}
        </h1>
        <p className="mt-1 text-[14px] text-muted">
          {items.length} items · about {formatRand(total)} at full price · {list.active ? <Status tone="good">Shown</Status> : <Status tone="muted">Hidden</Status>}
        </p>
      </header>

      <div className="mt-6">
        <Section title="The list">
          <ActionForm action={saveList} variant="outline">
            <input type="hidden" name="list_slug" value={list.slug} />
            <Row>
              <Field label="School">
                <Input name="school" defaultValue={list.school} maxLength={120} required />
              </Field>
              <Field label="Grade">
                <Input name="grade" defaultValue={list.grade} maxLength={40} required />
              </Field>
            </Row>
            <div className="mt-4">
              <Row>
                <Field label="Order" hint="Lower shows first.">
                  <Input name="position" type="number" min={0} max={999} defaultValue={list.position} required />
                </Field>
                <div className="flex items-end pb-2">
                  <Checkbox name="active" label="Shown in the store" defaultChecked={list.active} />
                </div>
              </Row>
            </div>
          </ActionForm>
        </Section>

        <Section title="Items" description="Shoppers can add the whole list to their bag, then change anything.">
          {items.length === 0 ? <p className="text-[14px] text-muted">Nothing on this list yet.</p> : null}
          <ul className="divide-y divide-line border-y border-line empty:hidden">
            {items.map((i) => {
              const v = i.variants;
              const name = v?.products ? (v.option_label ? `${v.products.name} · ${v.option_label}` : v.products.name) : "Missing item";
              const live = v?.active && v.products?.status === "active";
              return (
                <li key={i.variant_id} className="py-3">
                  <ActionForm action={saveItem} variant="outline" submitLabel="Save" className="flex flex-wrap items-end gap-3" footerClassName="mt-0">
                    <input type="hidden" name="list_slug" value={list.slug} />
                    <input type="hidden" name="variant_id" value={i.variant_id} />
                    <span className="min-w-40 flex-1 pb-2">
                      <span className="block text-[14px] font-semibold">{name}</span>
                      <span className="block text-[12px] text-muted">
                        {v?.sku}
                        {live ? null : <span className="font-bold text-warning"> · not on sale, hidden from shoppers</span>}
                      </span>
                    </span>
                    <Field label="Qty" className="w-20">
                      <Input name="qty" type="number" min={1} max={99} defaultValue={i.qty} required />
                    </Field>
                    <button name="intent" value="delete" className="h-11 text-[13px] font-semibold text-error underline-offset-4 hover:underline">
                      Remove
                    </button>
                  </ActionForm>
                </li>
              );
            })}
          </ul>
          <ActionForm action={addItem} submitLabel="Add item" pendingLabel="Adding…" className="flex flex-wrap items-end gap-3" footerClassName="mt-0">
            <input type="hidden" name="list_slug" value={list.slug} />
            <Field label="SKU or barcode" className="min-w-40 flex-1">
              <Input name="code" maxLength={40} className="uppercase" required />
            </Field>
            <Field label="Qty" className="w-20">
              <Input name="qty" type="number" min={1} max={99} defaultValue={1} required />
            </Field>
          </ActionForm>
        </Section>
      </div>
    </Page>
  );
}
