import Link from "next/link";
import { ActionForm } from "@/components/action-form";
import { Field, Input, MoneyInput, Page, PageHeader, Row, Section } from "@/components/form";
import { requireStaff } from "@/lib/staff";
import { staffDb } from "@/lib/supabase/server";
import { createProduct } from "../actions";
import { AisleSelect } from "../fields";

export const metadata = { title: "New product" };

/** The few things a product needs to exist. It starts hidden; the editor does the rest. */
export default async function NewProductPage() {
  await requireStaff(["stock_manager"]);
  const db = await staffDb();
  const { data: aisles } = await db.from("categories").select("slug, name, subcategories(slug, name, position)").order("position");

  return (
    <Page>
      <Link href="/products" className="text-[13px] font-semibold text-muted hover:text-ink">
        ← Products
      </Link>
      <div className="mt-3">
        <PageHeader eyebrow="Products" title="New product" description="It starts as a hidden draft. Next you'll add its description, photos, options and stock, then put it on sale." />
      </div>
      <ActionForm action={createProduct} submitLabel="Create draft" pendingLabel="Creating…" className="mt-8" footerClassName="border-t border-line pt-6">
        <Section title="The basics">
          <Field label="Name" hint="What shoppers see, e.g. “Gel pen, 0.7 mm, blue”.">
            <Input name="name" maxLength={160} required />
          </Field>
          <Row>
            <Field label="Brand">
              <Input name="brand" maxLength={80} required />
            </Field>
            <Field label="Where it sits in the shop">
              <AisleSelect aisles={(aisles ?? []).map((a) => ({ ...a, subcategories: [...a.subcategories].sort((x, y) => x.position - y.position) }))} />
            </Field>
          </Row>
          <Row>
            <Field label="Price" hint="Including VAT.">
              <MoneyInput name="price" placeholder="0.00" required />
            </Field>
            <Field label="SKU" hint="Your stock code: capitals, numbers and dashes.">
              <Input name="sku" maxLength={40} className="uppercase" required />
            </Field>
          </Row>
          <Field label="Web address (optional)" hint="Made from the name if you leave it empty: /product/your-product-name.">
            <Input name="slug" maxLength={80} pattern="[a-z0-9]+(-[a-z0-9]+)*" />
          </Field>
        </Section>
      </ActionForm>
    </Page>
  );
}
