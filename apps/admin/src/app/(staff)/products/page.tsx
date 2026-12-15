import { formatRand } from "@alert/core/money";
import Link from "next/link";
import { Empty, linkButtonInk, Page, PageHeader, Status } from "@/components/form";
import { cn } from "@/lib/cn";
import { requireStaff } from "@/lib/staff";
import { staffDb } from "@/lib/supabase/server";
import { ProductThumb } from "./thumb";

export const metadata = { title: "Products" };

const STATUSES = { all: "All", active: "On sale", draft: "Drafts", archived: "Archived", special: "On special", low: "Running low" } as const;
const PER_PAGE = 50;
type Search = { q?: string; status?: string; aisle?: string; page?: string };

/** Every product, searchable by name, brand, web address, SKU or barcode. */
export default async function ProductsPage({ searchParams }: { searchParams: Promise<Search> }) {
  await requireStaff(["stock_manager"]);
  const sp = await searchParams;
  const status = (sp.status && sp.status in STATUSES ? sp.status : "all") as keyof typeof STATUSES;
  const q = (sp.q ?? "").replace(/[^\p{L}\p{N}\- ]/gu, "").trim().slice(0, 60);
  const aisle = /^[a-z0-9-]+$/.test(sp.aisle ?? "") ? sp.aisle! : "";
  const page = Math.max(1, Math.min(500, Number.parseInt(sp.page ?? "1", 10) || 1));
  const db = await staffDb();

  // SKU and barcode matches find their product too.
  const skuHits = q
    ? ((await db.from("variants").select("product_id").or(`sku.ilike.*${q}*,barcode.eq.${/^\d+$/.test(q) ? q : "0"}`).limit(200)).data ?? []).map((v) => v.product_id)
    : [];
  const [{ data: categories }, levels, admin] = await Promise.all([
    db.from("categories").select("slug, name, subcategories(slug, name)").order("position"),
    db.from("stock_levels").select("variant_id, on_hand").limit(10000),
    db.from("variant_admin").select("variant_id, reorder_point").limit(10000),
  ]);
  const onHand = new Map<string, number>();
  for (const l of levels.data ?? []) onHand.set(l.variant_id, (onHand.get(l.variant_id) ?? 0) + l.on_hand);
  const reorder = new Map((admin.data ?? []).map((a) => [a.variant_id, a.reorder_point]));

  let query = db
    .from("products")
    .select("id, slug, name, brand, category_slug, subcategory_slug, price_cents, special_price_cents, special_ends_at, status, image, option_kind, variants(id, sku, active, image)", {
      count: "exact",
    })
    .order("name");
  if (status === "active" || status === "draft" || status === "archived") query = query.eq("status", status);
  if (status === "special") query = query.not("special_price_cents", "is", null);
  if (aisle) query = query.eq("category_slug", aisle);
  if (q) {
    const ids = skuHits.length ? `,id.in.(${[...new Set(skuHits)].join(",")})` : "";
    query = query.or(`name.ilike.*${q}*,brand.ilike.*${q}*,slug.ilike.*${q}*${ids}`);
  }
  if (status === "low") {
    const lowIds = [...onHand].filter(([v, n]) => n <= (reorder.get(v) ?? 0)).map(([v]) => v);
    const { data: lowVariants } = await db.from("variants").select("product_id").in("id", lowIds.length ? lowIds.slice(0, 200) : ["00000000-0000-0000-0000-000000000000"]);
    query = query.eq("status", "active").in("id", [...new Set((lowVariants ?? []).map((v) => v.product_id))].concat("00000000-0000-0000-0000-000000000000"));
  }
  const { data: products, count } = await query.range((page - 1) * PER_PAGE, page * PER_PAGE - 1);
  const total = count ?? 0;
  const names = new Map((categories ?? []).flatMap((c) => [[c.slug, c.name] as const, ...c.subcategories.map((s) => [`${c.slug}/${s.slug}`, s.name] as const)]));

  const href = (next: Partial<Search>) => {
    const p = new URLSearchParams();
    const m = { q, status, aisle, page: "1", ...next };
    if (m.q) p.set("q", m.q);
    if (m.status !== "all") p.set("status", m.status);
    if (m.aisle) p.set("aisle", m.aisle);
    if (m.page !== "1") p.set("page", m.page);
    return p.size ? `/products?${p}` : "/products";
  };

  return (
    <Page wide>
      <PageHeader
        eyebrow="Products"
        title={`${total.toLocaleString("en-ZA")} ${status === "all" && !q && !aisle ? "products" : "found"}`}
        actions={
          <>
            <Link href="/import" className="inline-flex h-10 items-center rounded-full border border-line-strong bg-surface px-4 text-[14px] font-semibold hover:border-ink">
              Import from Excel
            </Link>
            <Link href="/products/new" className={linkButtonInk}>
              New product
            </Link>
          </>
        }
      />

      <form action="/products" className="mt-6 flex flex-wrap items-end gap-3">
        {status !== "all" ? <input type="hidden" name="status" value={status} /> : null}
        <label className="min-w-0 flex-1 basis-64">
          <span className="sr-only">Search products</span>
          <input
            name="q"
            defaultValue={q}
            placeholder="Name, brand, SKU or barcode"
            className="h-11 w-full rounded-full border border-line-strong bg-surface px-4 text-[14px] focus:border-ink focus:outline-none focus:ring-2 focus:ring-pink/25"
          />
        </label>
        <label>
          <span className="sr-only">Aisle</span>
          <select
            name="aisle"
            defaultValue={aisle}
            className="h-11 rounded-full border border-line-strong bg-surface px-4 text-[14px] focus:border-ink focus:outline-none focus:ring-2 focus:ring-pink/25"
          >
            <option value="">Every aisle</option>
            {(categories ?? []).map((c) => (
              <option key={c.slug} value={c.slug}>
                {c.name}
              </option>
            ))}
          </select>
        </label>
        <button className="h-11 rounded-full bg-ink px-5 text-[14px] font-semibold text-paper">Search</button>
      </form>

      <nav aria-label="Product status" className="mt-5 flex gap-1 overflow-x-auto border-b border-line">
        {(Object.keys(STATUSES) as (keyof typeof STATUSES)[]).map((key) => (
          <Link
            key={key}
            href={href({ status: key })}
            aria-current={key === status ? "page" : undefined}
            className={cn(
              "-mb-px whitespace-nowrap border-b-2 px-3.5 py-3 text-[14px] font-semibold transition-colors",
              key === status ? "border-ink text-ink" : "border-transparent text-muted hover:text-ink",
            )}
          >
            {STATUSES[key]}
          </Link>
        ))}
      </nav>

      {!products?.length ? (
        <Empty title={q ? "No products match that search." : "Nothing here."}>
          {q || aisle || status !== "all" ? (
            <Link href="/products" className="font-semibold text-ink underline underline-offset-4">
              Show all products
            </Link>
          ) : null}
        </Empty>
      ) : (
        <>
          <ul className="divide-y divide-line border-b border-line">
            {products.map((p) => {
              const stock = p.variants.filter((v) => v.active).reduce((n, v) => n + (onHand.get(v.id) ?? 0), 0);
              const low = p.variants.some((v) => v.active && (onHand.get(v.id) ?? 0) <= (reorder.get(v.id) ?? 0));
              const image = p.image ?? p.variants.find((v) => v.image)?.image ?? null;
              return (
                <li key={p.id}>
                  <Link
                    href={`/products/${p.id}`}
                    className="grid grid-cols-[3rem_minmax(0,1fr)_auto] items-center gap-x-4 px-1 py-3 transition-colors hover:bg-ink/[0.03] lg:grid-cols-[3rem_minmax(0,1fr)_12rem_7rem_6rem_7rem] lg:px-3"
                  >
                    <ProductThumb path={image} />
                    <span className="min-w-0">
                      <span className="block truncate text-[15px] font-bold">{p.name}</span>
                      <span className="block truncate text-[13px] text-muted">
                        {p.brand} · {p.variants.length === 1 ? p.variants[0]!.sku : `${p.variants.length} ${p.option_kind === "colour" ? "colours" : "options"}`}
                      </span>
                    </span>
                    <span className="hidden truncate text-[13px] text-muted lg:block">
                      {names.get(p.category_slug)} › {names.get(`${p.category_slug}/${p.subcategory_slug}`) ?? p.subcategory_slug}
                    </span>
                    <span className="text-right tabular-nums">
                      {p.special_price_cents ? (
                        <>
                          <span className="block text-[14px] font-bold text-pink">{formatRand(p.special_price_cents)}</span>
                          <span className="block text-[12px] text-muted line-through">{formatRand(p.price_cents)}</span>
                        </>
                      ) : (
                        <span className="text-[14px] font-semibold">{formatRand(p.price_cents)}</span>
                      )}
                    </span>
                    <span className={cn("hidden text-right text-[14px] tabular-nums lg:block", low && p.status === "active" ? "font-bold text-warning" : "text-muted")}>
                      {stock} in stock
                    </span>
                    <span className="hidden text-right lg:block">
                      {p.status === "active" ? <Status tone="good">On sale</Status> : p.status === "draft" ? <Status tone="warn">Draft</Status> : <Status tone="muted">Archived</Status>}
                    </span>
                  </Link>
                </li>
              );
            })}
          </ul>
          <div className="mt-5 flex flex-wrap items-center justify-between gap-3 text-[14px]">
            <p className="text-muted">
              {(page - 1) * PER_PAGE + 1}–{Math.min(page * PER_PAGE, total)} of {total.toLocaleString("en-ZA")}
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
