import Link from "next/link";
import { Empty, Page, PageHeader } from "@/components/form";
import { cn } from "@/lib/cn";
import { requireStaff } from "@/lib/staff";
import { staffDb } from "@/lib/supabase/server";

export const metadata = { title: "Stock" };

const SHOW = { all: "Everything", low: "Running low", out: "Out of stock", held: "In bags now", problem: "Below zero" } as const;
const PER_PAGE = 100;
type Search = { q?: string; show?: string; page?: string };

function nowIso(): string {
  return new Date().toISOString();
}

/**
 * Stock per item: on hand, held in bags and unpaid orders, kept back for the store, and what's left
 * to sell online. Held stock is counted only while its hold is live, as the database does.
 */
export default async function StockPage({ searchParams }: { searchParams: Promise<Search> }) {
  await requireStaff(["stock_manager", "order_handler"]);
  const sp = await searchParams;
  const show = (sp.show && sp.show in SHOW ? sp.show : "all") as keyof typeof SHOW;
  const q = (sp.q ?? "").trim().toLowerCase().slice(0, 60);
  const page = Math.max(1, Number.parseInt(sp.page ?? "1", 10) || 1);
  const db = await staffDb();
  const [{ data: variants }, { data: levels }, { data: admin }, { data: holds }] = await Promise.all([
    db.from("variants").select("id, sku, option_label, active, products(name, status, online_buffer)").limit(10000),
    db.from("stock_levels").select("variant_id, on_hand").limit(10000),
    db.from("variant_admin").select("variant_id, reorder_point, reorder_qty, bin_location").limit(10000),
    db.from("stock_holds").select("variant_id, qty").gt("expires_at", nowIso()).limit(20000),
  ]);
  const onHand = new Map<string, number>();
  for (const l of levels ?? []) onHand.set(l.variant_id, (onHand.get(l.variant_id) ?? 0) + l.on_hand);
  const held = new Map<string, number>();
  for (const h of holds ?? []) held.set(h.variant_id, (held.get(h.variant_id) ?? 0) + h.qty);
  const rules = new Map((admin ?? []).map((a) => [a.variant_id, a]));

  const rows = (variants ?? [])
    .filter((v) => v.products && v.products.status !== "archived")
    .map((v) => {
      const hand = onHand.get(v.id) ?? 0;
      const hold = held.get(v.id) ?? 0;
      const buffer = v.products!.online_buffer;
      const rule = rules.get(v.id);
      return {
        id: v.id,
        sku: v.sku,
        name: v.option_label ? `${v.products!.name} · ${v.option_label}` : v.products!.name,
        draft: v.products!.status === "draft" || !v.active,
        hand,
        hold,
        buffer,
        available: Math.max(0, hand - hold - buffer),
        reorderPoint: rule?.reorder_point ?? 0,
        reorderQty: rule?.reorder_qty ?? 0,
        bin: rule?.bin_location ?? null,
      };
    })
    .filter((r) => !q || r.name.toLowerCase().includes(q) || r.sku.toLowerCase().includes(q))
    .filter((r) =>
      show === "low" ? !r.draft && r.hand <= r.reorderPoint : show === "out" ? !r.draft && r.available === 0 : show === "held" ? r.hold > 0 : show === "problem" ? r.hand < 0 : true,
    )
    .sort((a, b) => (show === "all" ? a.name.localeCompare(b.name) : a.hand - b.hand || a.name.localeCompare(b.name)));

  const total = rows.length;
  const shown = rows.slice((page - 1) * PER_PAGE, page * PER_PAGE);
  const units = rows.reduce((n, r) => n + Math.max(0, r.hand), 0);
  const href = (next: Partial<Search>) => {
    const p = new URLSearchParams();
    const m = { q: sp.q ?? "", show, page: "1", ...next };
    if (m.q) p.set("q", m.q);
    if (m.show !== "all") p.set("show", m.show);
    if (m.page !== "1") p.set("page", m.page);
    return p.size ? `/stock?${p}` : "/stock";
  };

  return (
    <Page wide>
      <PageHeader
        eyebrow="Stock"
        title={`${units.toLocaleString("en-ZA")} units on hand`}
        description="Stock only changes by recording what happened: a delivery, a return, a breakage or a count. Open an item to record one or see its history."
      />
      <form action="/stock" className="mt-6 flex flex-wrap gap-3">
        {show !== "all" ? <input type="hidden" name="show" value={show} /> : null}
        <label className="min-w-0 flex-1 basis-64">
          <span className="sr-only">Search stock</span>
          <input
            name="q"
            defaultValue={sp.q ?? ""}
            placeholder="Product name or SKU"
            className="h-11 w-full rounded-full border border-line-strong bg-surface px-4 text-[14px] focus:border-ink focus:outline-none focus:ring-2 focus:ring-pink/25"
          />
        </label>
        <button className="h-11 rounded-full bg-ink px-5 text-[14px] font-semibold text-paper">Search</button>
      </form>
      <nav aria-label="Show" className="mt-5 flex gap-1 overflow-x-auto border-b border-line">
        {(Object.keys(SHOW) as (keyof typeof SHOW)[]).map((key) => (
          <Link
            key={key}
            href={href({ show: key })}
            aria-current={key === show ? "page" : undefined}
            className={cn(
              "-mb-px whitespace-nowrap border-b-2 px-3.5 py-3 text-[14px] font-semibold transition-colors",
              key === show ? "border-ink text-ink" : "border-transparent text-muted hover:text-ink",
            )}
          >
            {SHOW[key]}
          </Link>
        ))}
      </nav>
      {total === 0 ? (
        <Empty title={show === "low" ? "Nothing is running low." : show === "problem" ? "Nothing is below zero." : "Nothing matches."} />
      ) : (
        <>
          <div className="mt-2 hidden grid-cols-[minmax(0,1fr)_9rem_5rem_5rem_5rem_6rem_7rem] gap-4 px-3 py-2 text-right text-[12px] font-semibold text-muted lg:grid">
            <span className="text-left">Item</span>
            <span className="text-left">SKU · shelf</span>
            <span>On hand</span>
            <span>Held</span>
            <span>Kept back</span>
            <span>To sell online</span>
            <span>Reorder at</span>
          </div>
          <ul className="divide-y divide-line border-y border-line">
            {shown.map((r) => (
              <li key={r.id}>
                <Link
                  href={`/stock/${r.id}`}
                  className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-4 gap-y-0.5 px-1 py-2.5 hover:bg-ink/[0.03] lg:grid-cols-[minmax(0,1fr)_9rem_5rem_5rem_5rem_6rem_7rem] lg:px-3"
                >
                  <span className="min-w-0 truncate text-[14px] font-semibold">
                    {r.name}
                    {r.draft ? <span className="ml-2 text-[12px] font-normal text-muted">not on sale</span> : null}
                  </span>
                  <span className="truncate text-[12px] text-muted max-lg:order-3">
                    {r.sku}
                    {r.bin ? ` · ${r.bin}` : ""}
                  </span>
                  <span className={cn("text-right text-[14px] font-bold tabular-nums", r.hand < 0 ? "text-error" : r.hand <= r.reorderPoint && !r.draft ? "text-warning" : "")}>
                    {r.hand}
                    <span className="font-normal text-muted lg:hidden"> on hand</span>
                  </span>
                  <span className="hidden text-right text-[14px] tabular-nums text-muted lg:block">{r.hold || "–"}</span>
                  <span className="hidden text-right text-[14px] tabular-nums text-muted lg:block">{r.buffer || "–"}</span>
                  <span className="text-right text-[14px] tabular-nums max-lg:order-4 max-lg:text-[12px] max-lg:text-muted">
                    {r.available}
                    <span className="lg:hidden"> to sell</span>
                  </span>
                  <span className="hidden text-right text-[13px] tabular-nums text-muted lg:block">
                    {r.reorderPoint}
                    {r.reorderQty ? ` (+${r.reorderQty})` : ""}
                  </span>
                </Link>
              </li>
            ))}
          </ul>
          <div className="mt-5 flex flex-wrap items-center justify-between gap-3 text-[14px]">
            <p className="text-muted">
              {(page - 1) * PER_PAGE + 1}–{Math.min(page * PER_PAGE, total)} of {total}
            </p>
            <div className="flex gap-2">
              {page > 1 ? (
                <Link href={href({ page: String(page - 1) })} className="rounded-full border border-line-strong px-4 py-2 font-semibold hover:border-ink">
                  ← Previous
                </Link>
              ) : null}
              {page * PER_PAGE < total ? (
                <Link href={href({ page: String(page + 1) })} className="rounded-full border border-line-strong px-4 py-2 font-semibold hover:border-ink">
                  Next →
                </Link>
              ) : null}
            </div>
          </div>
        </>
      )}
    </Page>
  );
}
