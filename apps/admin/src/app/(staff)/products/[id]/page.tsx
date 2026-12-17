import { formatRand } from "@alert/core/money";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ActionForm } from "@/components/action-form";
import { Checkbox, Field, Input, MoneyInput, Page, Row, Section, Select, Status, Textarea } from "@/components/form";
import { centsInput, saTimeInput } from "@/lib/admin";
import { margin, specsText, STATUS_NAMES, storeProblem, TAGS } from "@/lib/products";
import { requireStaff } from "@/lib/staff";
import { staffDb } from "@/lib/supabase/server";
import { addVariant, saveProduct, saveVariant } from "../actions";
import { AisleSelect } from "../fields";
import { ProductThumb } from "../thumb";

export const metadata = { title: "Product" };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

type VariantAdmin = { cost_price_cents: number | null; supplier_slug: string | null; bin_location: string | null; reorder_point: number; reorder_qty: number };

/** Everything about one product: what shoppers see, its price and specials, limits, shipping, and each variant with its stock and cost. */
export default async function ProductPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ created?: string }> }) {
  await requireStaff(["stock_manager"]);
  const { id } = await params;
  const { created } = await searchParams;
  if (!UUID.test(id)) notFound();
  const db = await staffDb();
  const [{ data: p }, { data: variants }, { data: aisles }, { data: suppliers }] = await Promise.all([
    db.from("products").select("*").eq("id", id).maybeSingle(),
    db.from("variants").select("*").eq("product_id", id).order("position"),
    db.from("categories").select("slug, name, subcategories(slug, name, position)").order("position"),
    db.from("suppliers").select("slug, name").order("name"),
  ]);
  if (!p) notFound();
  const ids = (variants ?? []).map((v) => v.id);
  const [{ data: admin }, { data: levels }] = await Promise.all([
    db.from("variant_admin").select("*").in("variant_id", ids.length ? ids : [id]),
    db.from("stock_levels").select("variant_id, on_hand").in("variant_id", ids.length ? ids : [id]),
  ]);
  const adminBy = new Map((admin ?? []).map((a) => [a.variant_id, a as VariantAdmin]));
  const stockBy = new Map<string, number>();
  for (const l of levels ?? []) stockBy.set(l.variant_id, (stockBy.get(l.variant_id) ?? 0) + l.on_hand);
  const problem = storeProblem(p, variants ?? []);
  const dims = (p.dimensions_mm ?? null) as { l?: number; w?: number; h?: number } | null;
  // Where the weight came from: the bag's delivery estimate leans on it; packed boxes refine guesses.
  const weightFrom =
    p.weight_source === "staff"
      ? "Typed in by staff."
      : p.weight_source === "learned"
        ? `Learned from ${p.weight_boxes} weighed ${p.weight_boxes === 1 ? "box" : "boxes"}. Type a weight to replace it.`
        : p.weight_source === "estimate"
          ? "An estimate from the product's name, corrected as packed boxes are weighed. Type a weight to replace it."
          : "No weight yet: delivery estimates use a 500 g stand-in until it has one.";
  const sortedAisles = (aisles ?? []).map((a) => ({ ...a, subcategories: [...a.subcategories].sort((x, y) => x.position - y.position) }));
  const webOrigin = process.env.WEB_ORIGIN ?? "http://localhost:3000";

  return (
    <Page wide>
      <Link href="/products" className="text-[13px] font-semibold text-muted hover:text-ink">
        ← Products
      </Link>
      <header className="mt-3 flex flex-wrap items-center gap-5">
        <ProductThumb path={p.image ?? variants?.find((v) => v.image)?.image ?? null} className="size-20 rounded-xl" />
        <div className="min-w-0 flex-1">
          <p className="text-[13px] font-bold text-pink">Product</p>
          <h1 className="type-display mt-1 text-[1.9rem] font-extrabold leading-tight">{p.name}</h1>
          <p className="mt-1 flex flex-wrap items-center gap-x-3 text-[14px] text-muted">
            {p.status === "active" ? <Status tone="good">On sale</Status> : p.status === "draft" ? <Status tone="warn">Draft</Status> : <Status tone="muted">Archived</Status>}
            <span>{p.brand}</span>
            {p.status === "active" ? (
              <a href={`${webOrigin}/product/${p.slug}`} target="_blank" rel="noreferrer" className="font-semibold text-ink underline underline-offset-4">
                View in the store ↗
              </a>
            ) : null}
          </p>
        </div>
      </header>
      {created ? (
        <p role="status" className="mt-6 border-l-2 border-success pl-3 text-[14px] font-semibold text-success">
          Draft created. Add a description and photo below, then set it to On sale.
        </p>
      ) : null}
      {problem ? (
        <p className="mt-6 border-l-2 border-warning pl-3 text-[14px]">
          <span className="font-bold text-warning">Not ready for the store.</span> {problem}
        </p>
      ) : null}

      <ActionForm action={saveProduct} submitLabel="Save product" className="mt-6" footerClassName="sticky bottom-0 z-10 -mx-5 border-t border-line bg-paper/95 px-5 py-4 backdrop-blur lg:-mx-10 lg:px-10">
        <input type="hidden" name="id" value={p.id} />
        <Section title="What shoppers see">
          <Field label="Name">
            <Input name="name" defaultValue={p.name} maxLength={160} required />
          </Field>
          <Row>
            <Field label="Brand">
              <Input name="brand" defaultValue={p.brand} maxLength={80} required />
            </Field>
            <Field label="Where it sits in the shop">
              <AisleSelect aisles={sortedAisles} defaultValue={`${p.category_slug}/${p.subcategory_slug}`} />
            </Field>
          </Row>
          <Field label="Description" hint="Up to 2,000 characters. Plain words, no formatting.">
            <Textarea name="description" defaultValue={p.description} rows={5} maxLength={2000} />
          </Field>
          <Field label="Details" hint={'One per line, as "Label: value", e.g. "Ink: Gel". Up to 20.'}>
            <Textarea name="specs" defaultValue={specsText(p.specs)} rows={4} />
          </Field>
          <fieldset>
            <legend className="text-[13px] font-semibold">Labels</legend>
            <div className="mt-2 grid grid-cols-1 gap-3 sm:grid-cols-3">
              {(Object.keys(TAGS) as (keyof typeof TAGS)[]).map((t) => (
                <Checkbox key={t} name={`tag_${t}`} label={TAGS[t]} defaultChecked={p.tags.includes(t)} />
              ))}
            </div>
          </fieldset>
          <Row>
            <Field label="Status">
              <Select name="status" defaultValue={p.status}>
                {(Object.keys(STATUS_NAMES) as (keyof typeof STATUS_NAMES)[]).map((s) => (
                  <option key={s} value={s}>
                    {STATUS_NAMES[s]}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label="Web address" hint="Changing it breaks links people saved.">
              <Input name="slug" defaultValue={p.slug} maxLength={80} pattern="[a-z0-9]+(-[a-z0-9]+)*" required />
            </Field>
          </Row>
        </Section>

        <Section title="Price" description="Including VAT. Specials start and end by themselves, in South African time.">
          <Row cols={3}>
            <Field label="Price">
              <MoneyInput name="price" defaultValue={centsInput(p.price_cents)} required />
            </Field>
            <Field label="Bulk: from how many" hint="Optional, 2 or more.">
              <Input name="bulk_min_qty" type="number" min={2} max={999} defaultValue={p.bulk_min_qty ?? ""} />
            </Field>
            <Field label="Bulk price, each">
              <MoneyInput name="bulk_price" defaultValue={centsInput(p.bulk_price_cents)} />
            </Field>
          </Row>
          <Row cols={3}>
            <Field label="Special price" hint="Leave empty for no special.">
              <MoneyInput name="special_price" defaultValue={centsInput(p.special_price_cents)} />
            </Field>
            <Field label="Special starts" hint="Empty: straight away.">
              <Input name="special_starts_at" type="datetime-local" defaultValue={saTimeInput(p.special_starts_at)} />
            </Field>
            <Field label="Special ends" hint="Empty: until you remove it.">
              <Input name="special_ends_at" type="datetime-local" defaultValue={saTimeInput(p.special_ends_at)} />
            </Field>
          </Row>
        </Section>

        <Section title="Limits" description="Bag holds keep stock for 30 minutes, so limits stop anyone hoarding.">
          <Row>
            <Field label="Most per bag" hint="Empty: the shop's default (Settings).">
              <Input name="max_per_bag" type="number" min={1} max={999} defaultValue={p.max_per_bag ?? ""} />
            </Field>
            <Field label="Kept back for the store" hint="Units never sold online, so the shelf isn't emptied.">
              <Input name="online_buffer" type="number" min={0} max={9999} defaultValue={p.online_buffer} required />
            </Field>
          </Row>
        </Section>

        <Section title="Shipping" description={`Used to work out courier delivery: heavy or bulky orders pay a surcharge. ${weightFrom}`}>
          <Row cols={4}>
            <Field label="Weight (g)">
              <Input name="weight_grams" type="number" min={1} defaultValue={p.weight_grams ?? ""} />
            </Field>
            <Field label="Length (mm)">
              <Input name="dim_l" type="number" min={1} defaultValue={dims?.l ?? ""} />
            </Field>
            <Field label="Width (mm)">
              <Input name="dim_w" type="number" min={1} defaultValue={dims?.w ?? ""} />
            </Field>
            <Field label="Height (mm)">
              <Input name="dim_h" type="number" min={1} defaultValue={dims?.h ?? ""} />
            </Field>
          </Row>
        </Section>

        <Section title="Photos" description="Paths on the store, like /seed/products/pen.webp. Uploading product photos here comes next.">
          <Field label="Main photo">
            <Input name="image" defaultValue={p.image ?? ""} maxLength={300} placeholder="/products/…webp" />
          </Field>
          <Field label="More photos" hint="One per line, up to 12.">
            <Textarea name="gallery" defaultValue={p.gallery.join("\n")} rows={3} />
          </Field>
        </Section>

        <Section title="Options" description="Does it come in colours or pack sizes? Each option is a variant below, with its own SKU and stock.">
          <div className="max-w-xs">
            <Field label="Option type">
              <Select name="option_kind" defaultValue={p.option_kind ?? ""}>
                <option value="">None, one item</option>
                <option value="colour">Colours</option>
                <option value="pack">Pack sizes</option>
              </Select>
            </Field>
          </div>
        </Section>
      </ActionForm>

      <section className="mt-12 border-t border-line pt-8">
        <h2 className="text-[11px] font-extrabold uppercase tracking-[0.16em] text-pink">Variants</h2>
        <p className="mt-1 text-[13px] text-muted">Each has its own SKU and stock. Cost, supplier, shelf and reordering are for staff only.</p>
        {(variants ?? []).map((v) => {
          const a = adminBy.get(v.id);
          const m = margin(v.price_cents ?? p.special_price_cents ?? p.price_cents, a?.cost_price_cents ?? null);
          const stock = stockBy.get(v.id) ?? 0;
          return (
            <div key={v.id} className="border-b border-line py-7">
              <div className="mb-4 flex flex-wrap items-baseline justify-between gap-3">
                <h3 className="text-[16px] font-bold">
                  {v.option_label ?? "The item"} <span className="font-normal text-muted">· {v.sku}</span>
                </h3>
                <p className="flex items-baseline gap-4 text-[14px]">
                  {v.active ? null : <Status tone="muted">Not on sale</Status>}
                  <span className={stock <= (a?.reorder_point ?? 0) ? "font-bold text-warning" : ""}>{stock} on hand</span>
                  <Link href={`/stock/${v.id}`} className="font-semibold underline underline-offset-4">
                    Stock and history
                  </Link>
                </p>
              </div>
              <VariantForm action={saveVariant} productId={p.id} variant={v} admin={a} suppliers={suppliers ?? []} optionKind={p.option_kind}>
                {m ? (
                  <p className="text-[13px] text-muted">
                    Keeps {formatRand(m.cents)} a unit after VAT and cost (<span className={m.percent < 15 ? "font-bold text-warning" : "font-semibold text-ink"}>{m.percent}%</span>).
                  </p>
                ) : null}
              </VariantForm>
            </div>
          );
        })}
        <div className="py-7">
          <h3 className="mb-4 text-[16px] font-bold">Add a variant</h3>
          <VariantForm action={addVariant} productId={p.id} suppliers={suppliers ?? []} optionKind={p.option_kind} />
        </div>
      </section>
    </Page>
  );
}

function VariantForm({
  action,
  productId,
  variant,
  admin,
  suppliers,
  optionKind,
  children,
}: {
  action: typeof saveVariant;
  productId: string;
  variant?: { id: string; sku: string; barcode: string | null; option_label: string | null; swatch: string | null; price_cents: number | null; image: string | null; position: number; active: boolean };
  admin?: VariantAdmin;
  suppliers: { slug: string; name: string }[];
  optionKind: string | null;
  children?: React.ReactNode;
}) {
  return (
    <ActionForm action={action} submitLabel={variant ? "Save variant" : "Add variant"} variant="outline">
      <input type="hidden" name="product_id" value={productId} />
      {variant ? <input type="hidden" name="variant_id" value={variant.id} /> : null}
      <div className="space-y-4">
        <Row cols={4}>
          <Field label="SKU">
            <Input name="sku" defaultValue={variant?.sku ?? ""} maxLength={40} className="uppercase" required />
          </Field>
          <Field label="Barcode">
            <Input name="barcode" defaultValue={variant?.barcode ?? ""} inputMode="numeric" pattern="\d{8,14}" />
          </Field>
          <Field label={optionKind === "pack" ? "Pack name" : optionKind === "colour" ? "Colour name" : "Option name"} hint={optionKind ? undefined : "Only with an option type."}>
            <Input name="option_label" defaultValue={variant?.option_label ?? ""} maxLength={60} />
          </Field>
          <Field label="Own price" hint="Empty: the product's price.">
            <MoneyInput name="price" defaultValue={centsInput(variant?.price_cents)} />
          </Field>
        </Row>
        <Row cols={4}>
          <Field label="Swatch" hint="For colours, like #2B4C7E.">
            <Input name="swatch" defaultValue={variant?.swatch ?? ""} maxLength={7} pattern="#[0-9a-fA-F]{6}" />
          </Field>
          <Field label="Photo">
            <Input name="image" defaultValue={variant?.image ?? ""} maxLength={300} />
          </Field>
          <Field label="Order" hint="Lower shows first.">
            <Input name="position" type="number" min={0} max={999} defaultValue={variant?.position ?? 0} required />
          </Field>
          <div className="flex items-end pb-2">
            <Checkbox name="active" label="On sale" defaultChecked={variant?.active ?? true} />
          </div>
        </Row>
        <Row cols={4}>
          <Field label="Cost price" hint="Excluding VAT. Staff only.">
            <MoneyInput name="cost" defaultValue={centsInput(admin?.cost_price_cents)} />
          </Field>
          <Field label="Supplier">
            <Select name="supplier_slug" defaultValue={admin?.supplier_slug ?? ""}>
              <option value="">None</option>
              {suppliers.map((s) => (
                <option key={s.slug} value={s.slug}>
                  {s.name}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Shelf" hint="Where it's kept.">
            <Input name="bin_location" defaultValue={admin?.bin_location ?? ""} maxLength={20} />
          </Field>
          <Row>
            <Field label="Reorder at">
              <Input name="reorder_point" type="number" min={0} defaultValue={admin?.reorder_point ?? 0} required />
            </Field>
            <Field label="Order qty">
              <Input name="reorder_qty" type="number" min={0} defaultValue={admin?.reorder_qty ?? 0} required />
            </Field>
          </Row>
        </Row>
        {children}
      </div>
    </ActionForm>
  );
}
