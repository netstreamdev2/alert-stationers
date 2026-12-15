import { formatDateTimeSA } from "@alert/core/time";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ActionForm } from "@/components/action-form";
import { Field, Input, Page, Row, Section, Select } from "@/components/form";
import { can } from "@/lib/admin";
import { cn } from "@/lib/cn";
import { requireStaff } from "@/lib/staff";
import { staffDb } from "@/lib/supabase/server";
import { recordMovement } from "../actions";

export const metadata = { title: "Stock item" };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const KIND_NAMES: Record<string, string> = {
  opening: "Opening stock",
  receive: "Delivery",
  sale: "Sold online",
  return: "Return",
  adjust: "Adjustment",
  stocktake: "Count",
  transfer_in: "Moved in",
  transfer_out: "Moved out",
};
const PER_PAGE = 50;

function nowIso(): string {
  return new Date().toISOString();
}

/** One item's stock: where it stands, every movement that made it so, and recording the next one. */
export default async function StockItemPage({ params, searchParams }: { params: Promise<{ variant: string }>; searchParams: Promise<{ page?: string }> }) {
  const staff = await requireStaff(["stock_manager", "order_handler"]);
  const { variant: id } = await params;
  if (!UUID.test(id)) notFound();
  const page = Math.max(1, Number.parseInt((await searchParams).page ?? "1", 10) || 1);
  const db = await staffDb();
  const [{ data: v }, { data: levels }, { data: locations }, { data: holds }, { data: moves, count }, { data: people }, { data: rule }] = await Promise.all([
    db.from("variants").select("id, sku, option_label, product_id, products(name, online_buffer)").eq("id", id).maybeSingle(),
    db.from("stock_levels").select("location_id, on_hand").eq("variant_id", id),
    db.from("locations").select("id, name, code, active").order("name"),
    db.from("stock_holds").select("kind, qty").eq("variant_id", id).gt("expires_at", nowIso()),
    db
      .from("stock_movements")
      .select("id, kind, qty, reference, note, actor, at, location_id", { count: "exact" })
      .eq("variant_id", id)
      .order("at", { ascending: false })
      .order("id", { ascending: false })
      .range((page - 1) * PER_PAGE, page * PER_PAGE - 1),
    db.from("staff").select("user_id, display_name"),
    db.from("variant_admin").select("reorder_point, reorder_qty, bin_location").eq("variant_id", id).maybeSingle(),
  ]);
  if (!v?.products) notFound();
  const name = v.option_label ? `${v.products.name} · ${v.option_label}` : v.products.name;
  const names = new Map((people ?? []).map((p) => [p.user_id, p.display_name]));
  const locs = (locations ?? []).filter((l) => l.active);
  const levelBy = new Map((levels ?? []).map((l) => [l.location_id, l.on_hand]));
  const hand = (levels ?? []).reduce((n, l) => n + l.on_hand, 0);
  const inBags = (holds ?? []).filter((h) => h.kind === "bag").reduce((n, h) => n + h.qty, 0);
  const inOrders = (holds ?? []).filter((h) => h.kind === "order").reduce((n, h) => n + h.qty, 0);
  const available = Math.max(0, hand - inBags - inOrders - v.products.online_buffer);
  const canRecord = can(staff.role, ["stock_manager"]);

  return (
    <Page wide>
      <Link href="/stock" className="text-[13px] font-semibold text-muted hover:text-ink">
        ← Stock
      </Link>
      <header className="mt-3">
        <p className="text-[13px] font-bold text-pink">Stock item</p>
        <h1 className="type-display mt-1 text-[1.9rem] font-extrabold leading-tight">{name}</h1>
        <p className="mt-1 text-[14px] text-muted">
          {v.sku}
          {rule?.bin_location ? ` · shelf ${rule.bin_location}` : ""} ·{" "}
          {can(staff.role, ["stock_manager"]) ? (
            <Link href={`/products/${v.product_id}`} className="font-semibold text-ink underline underline-offset-4">
              Edit product
            </Link>
          ) : null}
        </p>
      </header>

      <dl className="mt-8 grid grid-cols-2 gap-x-8 gap-y-6 border-y border-line py-6 sm:grid-cols-3 lg:grid-cols-6">
        <Figure label="On hand" value={hand} tone={hand < 0 ? "bad" : hand <= (rule?.reorder_point ?? 0) ? "warn" : undefined} />
        <Figure label="In bags (30 min)" value={inBags} />
        <Figure label="In unpaid orders" value={inOrders} />
        <Figure label="Kept back for store" value={v.products.online_buffer} />
        <Figure label="To sell online" value={available} />
        <Figure label="Reorder at" value={rule?.reorder_point ?? 0} note={rule?.reorder_qty ? `then order ${rule.reorder_qty}` : undefined} />
      </dl>
      {hand < 0 ? (
        <p className="mt-4 border-l-2 border-error pl-3 text-[14px]">
          <span className="font-bold text-error">Below zero.</span> Sales outran the records. Count the shelf and record the count.
        </p>
      ) : null}
      {locs.length > 1 ? (
        <p className="mt-4 text-[13px] text-muted">
          {locs.map((l) => `${l.name}: ${levelBy.get(l.id) ?? 0}`).join(" · ")}
        </p>
      ) : null}

      {canRecord ? (
        <div className="mt-6">
          <Section title="Record what happened" description="A delivery or return adds. An adjustment adds (+) or takes away (−). A count sets on-hand to what's on the shelf.">
            <ActionForm action={recordMovement} submitLabel="Record" pendingLabel="Recording…">
              <input type="hidden" name="variant_id" value={v.id} />
              <input type="hidden" name="seen" value={locs.length === 1 ? (levelBy.get(locs[0]!.id) ?? 0) : ""} />
              {locs.length === 1 ? <input type="hidden" name="location_id" value={locs[0]!.id} /> : null}
              <Row cols={locs.length > 1 ? 4 : 3}>
                <Field label="What happened">
                  <Select name="kind" defaultValue="receive">
                    <option value="receive">Delivery in (+)</option>
                    <option value="return">Customer return (+)</option>
                    <option value="adjust">Adjustment (+ or −)</option>
                    <option value="stocktake">Count: on the shelf now</option>
                  </Select>
                </Field>
                <Field label="Quantity" hint="For a count, the number on the shelf.">
                  <Input name="qty" type="number" min={-100000} max={1000000} required />
                </Field>
                <Field label="Reference" hint="Invoice, order or count sheet number.">
                  <Input name="reference" maxLength={120} required />
                </Field>
                {locs.length > 1 ? (
                  <Field label="Where">
                    <Select name="location_id">
                      {locs.map((l) => (
                        <option key={l.id} value={l.id}>
                          {l.name}
                        </option>
                      ))}
                    </Select>
                  </Field>
                ) : null}
              </Row>
              <div className="mt-4">
                <Field label="Note (optional)" hint="Why, for an adjustment: broken, lost, found.">
                  <Input name="note" maxLength={500} />
                </Field>
              </div>
            </ActionForm>
          </Section>
        </div>
      ) : null}

      <section className="mt-8">
        <h2 className="text-[11px] font-extrabold uppercase tracking-[0.16em] text-pink">History</h2>
        {!moves?.length ? (
          <p className="mt-4 text-[14px] text-muted">No movements yet.</p>
        ) : (
          <>
            <ul className="mt-4 divide-y divide-line border-y border-line">
              {moves.map((m) => (
                <li key={m.id} className="grid grid-cols-[minmax(0,1fr)_auto] gap-x-4 gap-y-0.5 px-1 py-2.5 sm:grid-cols-[9rem_9rem_minmax(0,1fr)_10rem_5rem] sm:items-center">
                  <span className="text-[13px] text-muted">{formatDateTimeSA(m.at)}</span>
                  <span className="text-[14px] font-semibold max-sm:order-first">{KIND_NAMES[m.kind] ?? m.kind}</span>
                  <span className="min-w-0 truncate text-[13px] max-sm:col-span-2">
                    {m.kind === "sale" && /^AS-/.test(m.reference) && can(staff.role, ["order_handler"]) ? (
                      <Link href={`/orders/${m.reference}`} className="font-semibold underline underline-offset-4">
                        {m.reference}
                      </Link>
                    ) : (
                      m.reference
                    )}
                    {m.note ? <span className="text-muted"> · {m.note}</span> : null}
                  </span>
                  <span className="truncate text-[13px] text-muted max-sm:hidden">{m.actor ? (names.get(m.actor) ?? "Former staff") : "The shop"}</span>
                  <span className={cn("text-right text-[15px] font-bold tabular-nums max-sm:row-start-1 max-sm:col-start-2", m.qty > 0 ? "text-success" : "text-ink")}>
                    {m.qty > 0 ? `+${m.qty}` : `−${Math.abs(m.qty)}`}
                  </span>
                </li>
              ))}
            </ul>
            <div className="mt-4 flex justify-between text-[14px]">
              <p className="text-muted">{(count ?? 0).toLocaleString("en-ZA")} movements</p>
              <div className="flex gap-2">
                {page > 1 ? (
                  <Link href={`/stock/${id}?page=${page - 1}`} className="rounded-full border border-line-strong px-4 py-2 font-semibold hover:border-ink">
                    ← Newer
                  </Link>
                ) : null}
                {page * PER_PAGE < (count ?? 0) ? (
                  <Link href={`/stock/${id}?page=${page + 1}`} className="rounded-full border border-line-strong px-4 py-2 font-semibold hover:border-ink">
                    Older →
                  </Link>
                ) : null}
              </div>
            </div>
          </>
        )}
      </section>
    </Page>
  );
}

function Figure({ label, value, tone, note }: { label: string; value: number; tone?: "warn" | "bad"; note?: string }) {
  return (
    <div>
      <dt className="text-[13px] text-muted">{label}</dt>
      <dd className={cn("mt-1 text-[1.6rem] font-extrabold leading-none tabular-nums", tone === "warn" && "text-warning", tone === "bad" && "text-error")}>{value}</dd>
      {note ? <dd className="mt-1 text-[12px] text-muted">{note}</dd> : null}
    </div>
  );
}
