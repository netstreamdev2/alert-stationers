import { formatDateTimeSA } from "@alert/core/time";
import Link from "next/link";
import { Empty, Page, PageHeader } from "@/components/form";
import { cn } from "@/lib/cn";
import { requireStaff } from "@/lib/staff";
import { staffDb } from "@/lib/supabase/server";

export const metadata = { title: "Audit log" };

const TABLES: Record<string, string> = {
  products: "Products",
  variants: "Variants",
  variant_admin: "Costs and reordering",
  suppliers: "Suppliers",
  categories: "Aisles",
  subcategories: "Shelves",
  school_lists: "School lists",
  staff: "Staff",
  account_blocks: "Blocks",
  customers: "Contact looks",
  shop_settings: "Settings",
  content_documents: "Published content",
  orders: "Orders",
};
/** Tables holding personal details: the log names the fields that changed, never their values. */
const PRIVATE = new Set(["profiles", "customers"]);
const PER_PAGE = 50;

function changes(oldRow: unknown, newRow: unknown): { key: string; from: string; to: string }[] {
  const o = (oldRow ?? {}) as Record<string, unknown>;
  const n = (newRow ?? {}) as Record<string, unknown>;
  const show = (v: unknown) => (v === null || v === undefined ? "–" : typeof v === "object" ? JSON.stringify(v) : String(v));
  return [...new Set([...Object.keys(o), ...Object.keys(n)])]
    .filter((k) => k !== "updated_at" && JSON.stringify(o[k]) !== JSON.stringify(n[k]))
    .map((k) => ({ key: k, from: show(o[k]), to: show(n[k]) }));
}

/** Every change made in the admin and by the shop's functions: who, when, and what changed. Owners only. */
export default async function AuditPage({ searchParams }: { searchParams: Promise<{ table?: string; page?: string }> }) {
  await requireStaff([]);
  const sp = await searchParams;
  const table = sp.table && /^[a-z_]+$/.test(sp.table) ? sp.table : "";
  const page = Math.max(1, Number.parseInt(sp.page ?? "1", 10) || 1);
  const db = await staffDb();
  let query = db.from("audit_log").select("id, at, actor, actor_role, action, table_name, row_key, old_row, new_row", { count: "exact" });
  if (table) query = query.eq("table_name", table);
  const [{ data: rows, count }, { data: people }] = await Promise.all([
    query.order("at", { ascending: false }).order("id", { ascending: false }).range((page - 1) * PER_PAGE, page * PER_PAGE - 1),
    db.from("staff").select("user_id, display_name"),
  ]);
  const names = new Map((people ?? []).map((p) => [p.user_id, p.display_name]));
  const link = (next: { table?: string; page?: number }) => {
    const p = new URLSearchParams();
    const t = next.table ?? table;
    if (t) p.set("table", t);
    if ((next.page ?? 1) > 1) p.set("page", String(next.page));
    return p.size ? `/audit?${p}` : "/audit";
  };

  return (
    <Page wide>
      <PageHeader eyebrow="Audit log" title="Who changed what" description="Written by the database on every change. It can't be edited or deleted, not even by owners." />
      <nav aria-label="Filter" className="mt-8 flex gap-1 overflow-x-auto border-b border-line">
        {[["", "Everything"], ...Object.entries(TABLES)].map(([key, label]) => (
          <Link
            key={key}
            href={link({ table: key })}
            aria-current={key === table ? "page" : undefined}
            className={cn(
              "-mb-px whitespace-nowrap border-b-2 px-3 py-3 text-[13px] font-semibold transition-colors",
              key === table ? "border-ink text-ink" : "border-transparent text-muted hover:text-ink",
            )}
          >
            {label}
          </Link>
        ))}
      </nav>
      {!rows?.length ? (
        <Empty title="Nothing recorded here yet." />
      ) : (
        <ul className="divide-y divide-line border-b border-line">
          {rows.map((r) => {
            const diff = changes(r.old_row, r.new_row);
            const hidden = PRIVATE.has(r.table_name ?? "");
            const who = r.actor ? (names.get(r.actor) ?? (r.actor_role === "authenticated" ? "A shopper" : "Former staff")) : r.actor_role === "service_role" ? "The store" : "The system";
            return (
              <li key={r.id} className="grid grid-cols-1 gap-x-4 gap-y-1 px-1 py-3 lg:grid-cols-[9rem_10rem_minmax(0,1fr)]">
                <span className="text-[13px] text-muted">{formatDateTimeSA(r.at)}</span>
                <span className="text-[14px] font-semibold">{who}</span>
                <div className="min-w-0">
                  <p className="text-[14px]">
                    <span className="font-bold">{r.action === "VIEW_CONTACT" ? "Viewed contact details" : r.action.toLowerCase()}</span>{" "}
                    <span className="text-muted">
                      {TABLES[r.table_name ?? ""] ?? r.table_name}
                      {r.row_key && !hidden ? ` · ${r.row_key}` : ""}
                    </span>
                  </p>
                  {diff.length && r.action === "UPDATE" ? (
                    <ul className="mt-1 space-y-0.5 text-[12px]">
                      {diff.slice(0, 8).map((d) => (
                        <li key={d.key} className="truncate">
                          <span className="font-semibold">{d.key}</span>
                          {hidden ? (
                            <span className="text-muted"> changed</span>
                          ) : (
                            <>
                              : <span className="text-muted line-through">{d.from.slice(0, 80)}</span> → {d.to.slice(0, 80)}
                            </>
                          )}
                        </li>
                      ))}
                      {diff.length > 8 ? <li className="text-muted">and {diff.length - 8} more</li> : null}
                    </ul>
                  ) : null}
                </div>
              </li>
            );
          })}
        </ul>
      )}
      <div className="mt-4 flex justify-between text-[14px]">
        <p className="text-muted">{(count ?? 0).toLocaleString("en-ZA")} entries</p>
        <div className="flex gap-2">
          {page > 1 ? (
            <Link href={link({ page: page - 1 })} className="rounded-full border border-line-strong px-4 py-2 font-semibold hover:border-ink">
              ← Newer
            </Link>
          ) : null}
          {page * PER_PAGE < (count ?? 0) ? (
            <Link href={link({ page: page + 1 })} className="rounded-full border border-line-strong px-4 py-2 font-semibold hover:border-ink">
              Older →
            </Link>
          ) : null}
        </div>
      </div>
    </Page>
  );
}
