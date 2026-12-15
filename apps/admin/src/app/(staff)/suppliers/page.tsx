import { ActionForm } from "@/components/action-form";
import { Field, Input, Page, PageHeader, Row, Section } from "@/components/form";
import { requireStaff } from "@/lib/staff";
import { staffDb } from "@/lib/supabase/server";
import { addSupplier, saveSupplier } from "./actions";

export const metadata = { title: "Suppliers" };

/** Who stock comes from and how long it takes. Staff only; shoppers never see suppliers. */
export default async function SuppliersPage() {
  await requireStaff(["stock_manager"]);
  const db = await staffDb();
  const [{ data: suppliers }, { data: links }] = await Promise.all([
    db.from("suppliers").select("slug, name, lead_time_days, contact_email").order("name"),
    db.from("variant_admin").select("supplier_slug").not("supplier_slug", "is", null).limit(10000),
  ]);
  const counts = new Map<string, number>();
  for (const l of links ?? []) counts.set(l.supplier_slug!, (counts.get(l.supplier_slug!) ?? 0) + 1);

  return (
    <Page>
      <PageHeader eyebrow="Suppliers" title={`${suppliers?.length ?? 0} suppliers`} description="Set each item's supplier on its product page." />
      <div className="mt-6">
        {(suppliers ?? []).map((s) => {
          const n = counts.get(s.slug) ?? 0;
          return (
            <Section key={s.slug} title={s.name} description={`${n} ${n === 1 ? "item" : "items"}`}>
              <ActionForm action={saveSupplier} variant="outline" footerClassName="mt-4">
                <input type="hidden" name="slug" value={s.slug} />
                <Row cols={3}>
                  <Field label="Name">
                    <Input name="name" defaultValue={s.name} maxLength={120} required />
                  </Field>
                  <Field label="Delivery time (days)">
                    <Input name="lead_time_days" type="number" min={0} max={365} defaultValue={s.lead_time_days} required />
                  </Field>
                  <Field label="Orders email">
                    <Input name="contact_email" type="email" defaultValue={s.contact_email ?? ""} maxLength={254} />
                  </Field>
                </Row>
                {n === 0 ? (
                  <button name="intent" value="delete" className="mt-3 text-[13px] font-semibold text-error underline-offset-4 hover:underline">
                    Remove this supplier
                  </button>
                ) : null}
              </ActionForm>
            </Section>
          );
        })}
        <Section title="Add a supplier">
          <ActionForm action={addSupplier} submitLabel="Add supplier" pendingLabel="Adding…">
            <Row>
              <Field label="Name">
                <Input name="name" maxLength={120} required />
              </Field>
              <Field label="Short name" hint="Lowercase and dashes, e.g. paper-co.">
                <Input name="slug" maxLength={80} pattern="[a-z0-9]+(-[a-z0-9]+)*" required />
              </Field>
            </Row>
            <div className="mt-4">
              <Row>
                <Field label="Delivery time (days)">
                  <Input name="lead_time_days" type="number" min={0} max={365} defaultValue={7} required />
                </Field>
                <Field label="Orders email">
                  <Input name="contact_email" type="email" maxLength={254} />
                </Field>
              </Row>
            </div>
          </ActionForm>
        </Section>
      </div>
    </Page>
  );
}
