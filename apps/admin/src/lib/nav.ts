import { can, type StaffRole } from "./admin";
import { lowStock } from "./dashboard";
import { staffDb } from "./supabase/server";

/**
 * The admin's sections and the live badges beside them. Shared by the sidebar and the ⌘K palette.
 * Each section shows only to the roles the database lets do that work.
 */

export type IconName =
  | "home"
  | "box"
  | "card"
  | "people"
  | "tag"
  | "shelves"
  | "aisles"
  | "truck"
  | "list"
  | "upload"
  | "layout"
  | "badge"
  | "sliders"
  | "history"
  | "store"
  | "scan";

export interface NavItem {
  href: string;
  label: string;
  icon: IconName;
  roles: StaffRole[];
  exact?: boolean;
  /** Extra words the ⌘K palette matches on. */
  keywords?: string;
}

export interface NavGroup {
  key: string;
  label: string;
  items: NavItem[];
}

export const NAV: NavGroup[] = [
  {
    key: "top",
    label: "",
    items: [
      {
        href: "/",
        label: "Overview",
        icon: "home",
        roles: ["content_editor", "stock_manager", "order_handler"],
        exact: true,
        keywords: "dashboard sales kpis best sellers",
      },
    ],
  },
  {
    key: "sell",
    label: "Sell",
    items: [
      { href: "/orders", label: "Orders", icon: "box", roles: ["order_handler"], keywords: "pack ship collect" },
      {
        href: "/collect",
        label: "Collect",
        icon: "scan",
        roles: ["order_handler"],
        keywords: "counter hand over pickup qr code customer collection",
      },
      { href: "/payments", label: "Payments", icon: "card", roles: ["order_handler"], keywords: "payfast refunds notices money" },
      { href: "/customers", label: "Customers", icon: "people", roles: [], keywords: "shoppers block users" },
    ],
  },
  {
    key: "catalogue",
    label: "Catalogue",
    items: [
      { href: "/products", label: "Products", icon: "tag", roles: ["stock_manager"], keywords: "prices specials variants sku" },
      {
        href: "/stock",
        label: "Stock",
        icon: "shelves",
        roles: ["stock_manager", "order_handler"],
        keywords: "inventory delivery count stocktake low",
      },
      { href: "/categories", label: "Categories", icon: "aisles", roles: [], keywords: "aisles shelves" },
      { href: "/suppliers", label: "Suppliers", icon: "truck", roles: ["stock_manager"] },
      {
        href: "/school-lists",
        label: "School lists",
        icon: "list",
        roles: ["stock_manager", "content_editor"],
        keywords: "grades schools",
      },
      { href: "/import", label: "Import", icon: "upload", roles: ["stock_manager"], keywords: "excel spreadsheet" },
    ],
  },
  {
    key: "content",
    label: "Content",
    items: [{ href: "/content/home", label: "Home page", icon: "layout", roles: ["content_editor"], keywords: "banners cms publish" }],
  },
  {
    key: "shop",
    label: "Shop",
    items: [
      { href: "/stores", label: "Stores", icon: "store", roles: [], keywords: "collect collection branches map hours pickup" },
      { href: "/staff", label: "Staff", icon: "badge", roles: [], keywords: "people roles access" },
      { href: "/settings", label: "Settings", icon: "sliders", roles: [], keywords: "bag limits hold" },
      { href: "/audit", label: "Audit log", icon: "history", roles: [], keywords: "history changes who" },
    ],
  },
];

export function navFor(role: StaffRole): NavGroup[] {
  return NAV.map((g) => ({ ...g, items: g.items.filter((i) => can(role, i.roles)) })).filter((g) => g.items.length > 0);
}

export const ALL_HREFS = new Set(NAV.flatMap((g) => g.items.map((i) => i.href)));
export const GROUP_KEYS = new Set(NAV.map((g) => g.key));

/**
 * A badge beside a section: a crisp rectangular sticker, never a dot-in-a-pill.
 * red: needs fixing (stock out, money owed back). amber: work waiting (flash: orders to pack).
 * green: all clear. ink: news. muted: for information.
 */
export interface Badge {
  tone: "red" | "amber" | "flash" | "green" | "ink" | "muted";
  /** What the sticker shows: a number, a word, or "" for a tick. */
  text: string;
  /** The same in words, for screen readers and the tooltip. */
  label: string;
}

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

/** Every badge this person may see. Each is one cheap count; roles that can't see a section skip its query. */
export async function navBadges(role: StaffRole): Promise<Record<string, Badge>> {
  const db = await staffDb();
  const orders = can(role, ["order_handler"]);
  const stock = can(role, ["stock_manager"]);
  const content = can(role, ["content_editor"]);
  const owner = role === "owner";
  const week = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000).toISOString();

  const [toPack, ready, refunds, refused, low, drafts, home, staff] = await Promise.all([
    orders ? db.from("orders").select("id", { count: "exact", head: true }).in("status", ["paid", "packing"]) : null,
    orders
      ? db.from("orders").select("id", { count: "exact", head: true }).in("status", ["packed", "shipped", "out_for_delivery", "ready"])
      : null,
    orders ? db.from("order_events").select("id", { count: "exact", head: true }).eq("kind", "refund_due").gte("at", week) : null,
    orders
      ? db.from("payment_notifications").select("id", { count: "exact", head: true }).neq("verdict", "recorded").gte("received_at", week)
      : null,
    stock ? lowStock(role) : null,
    stock ? db.from("products").select("id", { count: "exact", head: true }).eq("status", "draft") : null,
    content
      ? Promise.all([
          db.from("content_drafts").select("updated_at").eq("document_key", "page:home").maybeSingle(),
          db.from("content_documents").select("published_at").eq("key", "page:home").maybeSingle(),
        ])
      : null,
    owner ? db.rpc("admin_staff") : null,
  ]);

  const badges: Record<string, Badge> = {};
  if (toPack) {
    const n = toPack.count ?? 0;
    const moving = ready?.count ?? 0;
    badges["/orders"] =
      n > 0
        ? { tone: "flash", text: String(n), label: `${plural(n, "order", "orders")} to pack` }
        : moving > 0
          ? {
              tone: "amber",
              text: String(moving),
              label: `Nothing to pack · ${plural(moving, "order", "orders")} on the way or waiting for collection`,
            }
          : { tone: "green", text: "", label: "Nothing to pack" };
  }
  if (refunds || refused) {
    const r = refunds?.count ?? 0;
    const f = refused?.count ?? 0;
    if (r > 0) badges["/payments"] = { tone: "red", text: String(r), label: `${plural(r, "refund", "refunds")} due this week` };
    else if (f > 0)
      badges["/payments"] = {
        tone: "amber",
        text: String(f),
        label: `${plural(f, "payment notice", "payment notices")} refused this week`,
      };
  }
  if (low) {
    const out = low.filter((v) => v.onHand <= 0).length;
    if (low.length > 0)
      badges["/stock"] = {
        tone: "red",
        text: String(low.length),
        label: `${plural(low.length, "item", "items")} at the reorder point${out ? `, ${out} sold out` : ""}`,
      };
  }
  if (drafts && (drafts.count ?? 0) > 0)
    badges["/products"] = {
      tone: "muted",
      text: String(drafts.count),
      label: `${plural(drafts.count ?? 0, "draft", "drafts")}, not on sale yet`,
    };
  if (home) {
    const [draft, doc] = home;
    const saved = draft.data?.updated_at;
    const published = doc.data?.published_at;
    if (saved && (!published || saved > published))
      badges["/content/home"] = { tone: "amber", text: "Draft", label: "Changes saved but not published" };
  }
  if (staff?.data) {
    const missing = staff.data.filter((s) => s.active && !s.has_authenticator).length;
    if (missing > 0)
      badges["/staff"] = {
        tone: "amber",
        text: String(missing),
        label: `${plural(missing, "person hasn't", "people haven't")} set up an authenticator`,
      };
  }
  return badges;
}
