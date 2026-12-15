import { ActionForm } from "@/components/action-form";
import { Checkbox, Field, Input, Page, PageHeader, Row, Section } from "@/components/form";
import { requireStaff } from "@/lib/staff";
import { staffDb } from "@/lib/supabase/server";
import { addShelf, saveAisle, saveShelf } from "./actions";

export const metadata = { title: "Categories" };

/**
 * The shop's aisles and their shelves. The six aisles are part of the store's design (each has its
 * colour and artwork), so they're edited here but not added; shelves can be added freely.
 */
export default async function CategoriesPage() {
  await requireStaff([]);
  const db = await staffDb();
  const [{ data: aisles }, { data: products }] = await Promise.all([
    db.from("categories").select("slug, name, blurb, position, active, subcategories(slug, name, position)").order("position"),
    db.from("products").select("category_slug, subcategory_slug").neq("status", "archived").limit(10000),
  ]);
  const counts = new Map<string, number>();
  for (const p of products ?? []) counts.set(`${p.category_slug}/${p.subcategory_slug}`, (counts.get(`${p.category_slug}/${p.subcategory_slug}`) ?? 0) + 1);

  return (
    <Page>
      <PageHeader
        eyebrow="Categories"
        title="Aisles and shelves"
        description="Rename and reorder aisles, and add shelves inside them. A new aisle needs its own colour and artwork in the store's design, so ask for one rather than adding it here."
      />
      <div className="mt-6">
        {(aisles ?? []).map((a) => (
          <Section key={a.slug} title={a.name} description={`/shop/${a.slug}`}>
            <ActionForm action={saveAisle} variant="outline" submitLabel="Save aisle">
              <input type="hidden" name="slug" value={a.slug} />
              <Row cols={3}>
                <Field label="Name">
                  <Input name="name" defaultValue={a.name} maxLength={60} required />
                </Field>
                <Field label="Order" hint="Lower shows first.">
                  <Input name="position" type="number" min={0} max={999} defaultValue={a.position} required />
                </Field>
                <div className="flex items-end pb-2">
                  <Checkbox name="active" label="Shown in the store" defaultChecked={a.active} />
                </div>
              </Row>
              <div className="mt-4">
                <Field label="The line under the name">
                  <Input name="blurb" defaultValue={a.blurb} maxLength={300} required />
                </Field>
              </div>
            </ActionForm>

            <h3 className="pt-2 text-[13px] font-semibold">Shelves</h3>
            <ul className="divide-y divide-line border-y border-line">
              {[...a.subcategories]
                .sort((x, y) => x.position - y.position)
                .map((s) => {
                  const n = counts.get(`${a.slug}/${s.slug}`) ?? 0;
                  return (
                    <li key={s.slug} className="py-3">
                      <ActionForm action={saveShelf} variant="outline" submitLabel="Save" className="flex flex-wrap items-end gap-3" footerClassName="mt-0">
                        <input type="hidden" name="category_slug" value={a.slug} />
                        <input type="hidden" name="slug" value={s.slug} />
                        <Field label="Shelf" className="min-w-40 flex-1" hint={`${n} ${n === 1 ? "product" : "products"}`}>
                          <Input name="name" defaultValue={s.name} maxLength={60} required />
                        </Field>
                        <Field label="Order" className="w-24">
                          <Input name="position" type="number" min={0} max={999} defaultValue={s.position} required />
                        </Field>
                        {n === 0 ? (
                          <button name="intent" value="delete" className="mb-6 h-11 text-[13px] font-semibold text-error underline-offset-4 hover:underline">
                            Remove
                          </button>
                        ) : null}
                      </ActionForm>
                    </li>
                  );
                })}
            </ul>
            <ActionForm action={addShelf} variant="outline" submitLabel="Add shelf" className="flex flex-wrap items-end gap-3" footerClassName="mt-0">
              <input type="hidden" name="category_slug" value={a.slug} />
              <Field label="New shelf" className="min-w-40 flex-1">
                <Input name="name" maxLength={60} required />
              </Field>
              <Field label="Web address" className="w-44">
                <Input name="slug" maxLength={80} pattern="[a-z0-9]+(-[a-z0-9]+)*" required />
              </Field>
              <Field label="Order" className="w-24">
                <Input name="position" type="number" min={0} max={999} defaultValue={a.subcategories.length} required />
              </Field>
            </ActionForm>
          </Section>
        ))}
      </div>
    </Page>
  );
}
