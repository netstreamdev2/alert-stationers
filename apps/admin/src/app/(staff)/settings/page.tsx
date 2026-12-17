import { heavyBandsSchema } from "@alert/core/delivery-schema";
import { formatDateTimeSA } from "@alert/core/time";
import { ActionForm } from "@/components/action-form";
import { Field, Input, MoneyInput, Page, PageHeader, Row, Section, Select } from "@/components/form";
import { centsInput } from "@/lib/admin";
import { requireStaff } from "@/lib/staff";
import { staffDb } from "@/lib/supabase/server";
import { saveSettings } from "./actions";

export const metadata = { title: "Settings" };

/** The shop's bag rules: how long stock is held, and the limits that stop hoarding. */
export default async function SettingsPage() {
  await requireStaff([]);
  const db = await staffDb();
  const [{ data: s }, { data: stores }] = await Promise.all([
    db.from("shop_settings").select("*").maybeSingle(),
    db.from("locations").select("id, name, active").eq("kind", "store").order("name"),
  ]);
  if (!s) return null;
  const parsedBands = heavyBandsSchema.safeParse(s.heavy_bands);
  const bands = parsedBands.success ? parsedBands.data : [];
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
        <Section
          title="Courier delivery"
          description={
            <>
              What shoppers pay to have an order delivered; collecting in store is always free. The bag shows it, checkout charges it,
              and each order keeps what it paid. These are <strong>test values</strong> until Alert Stationers sets theirs.
            </>
          }
        >
          <Row>
            <Field label="Delivery fee" hint="Every courier order, incl. VAT. R0 to R1 000.">
              <MoneyInput name="delivery_fee" defaultValue={centsInput(s.delivery_fee_cents)} required />
            </Field>
            <Field label="Free delivery from" hint="Goods total, incl. VAT. Blank: never free. Surcharges still apply.">
              <MoneyInput name="free_delivery_from" defaultValue={centsInput(s.free_delivery_from_cents)} />
            </Field>
          </Row>
          <Row>
            <Field label="Outlying-area surcharge" hint="When The Courier Guy reaches the address only on its regional services. R0 for none.">
              <MoneyInput name="remote_surcharge" defaultValue={centsInput(s.remote_surcharge_cents)} required />
            </Field>
          </Row>
          <div className="mt-2">
            <p className="text-[13px] font-semibold">Large or heavy orders</p>
            <p className="mt-1 max-w-prose text-[12px] text-muted">
              Added when an order ships at more than the weight: the boxes&rsquo; weight, or their size (length &times; width &times; height in cm
              &divide; 5000), whichever is more, as the courier charges. The highest band passed applies. Up to four, each heavier and dearer
              than the one before; clear a row to drop it.
            </p>
            {[0, 1, 2, 3].map((i) => (
              <Row key={i}>
                <Field label={`Band ${i + 1}: over (kg)`}>
                  <Input name={`heavy_kg_${i + 1}`} inputMode="decimal" defaultValue={bands[i]?.overKg ?? ""} />
                </Field>
                <Field label="Add">
                  <MoneyInput name={`heavy_rand_${i + 1}`} defaultValue={centsInput(bands[i]?.cents)} />
                </Field>
              </Row>
            ))}
          </div>
        </Section>
        <Section title="Courier" description="The store The Courier Guy collects courier orders from. Its address and phone number go on every waybill.">
          <div className="max-w-sm">
            <Field label="Courier orders leave from" hint="Until this is set, orders can't be booked with the courier.">
              <Select name="courier_from" defaultValue={s.courier_from_location_id ?? ""}>
                <option value="">Not set yet</option>
                {(stores ?? []).map((store) => (
                  <option key={store.id} value={store.id} disabled={!store.active}>
                    {store.name}
                    {store.active ? "" : " (closed)"}
                  </option>
                ))}
              </Select>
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
