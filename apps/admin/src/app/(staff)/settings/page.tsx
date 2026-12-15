import { formatDateTimeSA } from "@alert/core/time";
import { ActionForm } from "@/components/action-form";
import { Field, Input, Page, PageHeader, Row, Section } from "@/components/form";
import { requireStaff } from "@/lib/staff";
import { staffDb } from "@/lib/supabase/server";
import { saveSettings } from "./actions";

export const metadata = { title: "Settings" };

/** The shop's bag rules: how long stock is held, and the limits that stop hoarding. */
export default async function SettingsPage() {
  await requireStaff([]);
  const db = await staffDb();
  const { data: s } = await db.from("shop_settings").select("*").maybeSingle();
  if (!s) return null;
  return (
    <Page>
      <PageHeader eyebrow="Settings" title="Bag and order rules" description={`Adding to a bag holds stock, so these limits stop anyone emptying a shelf. Last changed ${formatDateTimeSA(s.updated_at)}.`} />
      <ActionForm action={saveSettings} className="mt-6" footerClassName="border-t border-line pt-6">
        <Section title="Holding stock" description="How long an item in a bag stays reserved before it goes back on sale.">
          <div className="max-w-xs">
            <Field label="Hold time (minutes)" hint="5 to 120.">
              <Input name="bag_hold_minutes" type="number" min={5} max={120} defaultValue={s.bag_hold_minutes} required />
            </Field>
          </div>
        </Section>
        <Section title="Limits per bag" description="A product can set its own “most per bag” on its page.">
          <Row>
            <Field label="Most of one item" hint="Unless the product says otherwise.">
              <Input name="default_max_per_item" type="number" min={1} max={999} defaultValue={s.default_max_per_item} required />
            </Field>
            <Field label="Different items in one bag">
              <Input name="max_bag_lines" type="number" min={1} max={200} defaultValue={s.max_bag_lines} required />
            </Field>
          </Row>
          <Row>
            <Field label="Units in a guest's bag" hint="Not signed in.">
              <Input name="max_bag_units_guest" type="number" min={1} max={2000} defaultValue={s.max_bag_units_guest} required />
            </Field>
            <Field label="Units in a signed-in bag">
              <Input name="max_bag_units_account" type="number" min={1} max={5000} defaultValue={s.max_bag_units_account} required />
            </Field>
          </Row>
        </Section>
        <Section title="Minimum order" description="The goods total, including VAT and before delivery, an order must reach. Shoppers see how far off they are in the bag and at checkout. 0 means no minimum.">
          <div className="max-w-xs">
            <Field label="Minimum order (rand)" hint="Whole rand, 0 to 10 000.">
              <Input name="min_order_rand" type="number" min={0} max={10000} step={1} defaultValue={Math.round(s.min_order_cents / 100)} required />
            </Field>
          </div>
        </Section>
        <Section title="Speed limit" description="Stops scripts hammering the bag.">
          <div className="max-w-xs">
            <Field label="Bag changes a minute, per shopper" hint="10 to 600.">
              <Input name="bag_ops_per_minute" type="number" min={10} max={600} defaultValue={s.bag_ops_per_minute} required />
            </Field>
          </div>
        </Section>
      </ActionForm>
    </Page>
  );
}
