/**
 * The shopper's bag, held on the server. The database decides how many units can be held (stock,
 * per-item and per-bag limits) and holds them for 30 minutes; this module only asks and shows the
 * answer. Prices come from the shared Catalogue rules, the same ones the web store uses.
 */
import { Catalogue } from "@alert/core/catalogue";
import type { CatalogueResponse, PublicProduct } from "@alert/core/public";
import { bagSnapshotSchema, describeNotice, describeRefreshNotice, type BagSnapshot } from "@alert/db/bag";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useMemo } from "react";
import { db, ensureSession, hasSession, liveChannel } from "./supabase";

const BAG_KEY = ["bag"] as const;
const EMPTY: BagSnapshot = { cartId: null, holdsExpireAt: null, lines: [], notices: [] };

export type BagResult = { ok: true; message?: string } | { ok: false; message: string };

function rpcError(code: string | undefined): string {
  return code === "PT429" ? "You're going a little fast. Wait a moment, then try again." : "Something went wrong. Please try again.";
}

function parse(data: unknown): BagSnapshot {
  const parsed = bagSnapshotSchema.safeParse(data);
  if (!parsed.success) throw new Error("The bag came back in a shape this app can't read.");
  return parsed.data;
}

/** The bag as the server has it. Re-syncs when the app returns to the foreground. */
export function useBag() {
  return useQuery({
    queryKey: BAG_KEY,
    queryFn: async () => {
      if (!(await hasSession())) return EMPTY;
      const { data, error } = await db.rpc("bag_get");
      if (error) throw new Error(rpcError(error.code));
      return parse(data);
    },
    staleTime: 15_000,
  });
}

/** Units in the bag, for badges. */
export function useBagCount(): number {
  const { data } = useBag();
  return data?.lines.reduce((sum, l) => sum + l.qty, 0) ?? 0;
}

/**
 * Listens for changes to this shopper's bag made anywhere (another device, the website once they
 * share an account) and refetches. Row Level Security limits the feed to their own bag.
 */
export function useBagSync() {
  const client = useQueryClient();
  const { data } = useBag();
  const cartId = data?.cartId ?? null;
  useEffect(() => {
    if (!cartId) return;
    const channel = liveChannel(`bag-${cartId}`)
      .on("postgres_changes", { event: "UPDATE", schema: "public", table: "carts", filter: `id=eq.${cartId}` }, () => {
        void client.invalidateQueries({ queryKey: BAG_KEY });
      })
      .subscribe();
    return () => {
      void db.removeChannel(channel);
    };
  }, [cartId, client]);
}

/** The SKU id a shopper means: the option's, or the product's own. */
export function variantIdOf(product: PublicProduct, optionKey?: string): string | undefined {
  if (optionKey) return product.options?.values.find((o) => o.key === optionKey)?.variantId;
  return product.options ? undefined : product.variantId;
}

export function useBagActions() {
  const client = useQueryClient();

  const change = useMutation({
    mutationFn: async (input: { variantId: string; qty: number; mode: "add" | "set" }) => {
      await ensureSession();
      const { data, error } = await db.rpc("bag_set_line", { p_variant_id: input.variantId, p_qty: input.qty, p_mode: input.mode });
      if (error) throw new Error(rpcError(error.code));
      return parse(data);
    },
    onSuccess: (bag) => client.setQueryData(BAG_KEY, bag),
  });

  const refresh = useMutation({
    mutationFn: async () => {
      if (!(await hasSession())) return EMPTY;
      const { data, error } = await db.rpc("bag_refresh");
      if (error) throw new Error(rpcError(error.code));
      return parse(data);
    },
    onSuccess: (bag) => client.setQueryData(BAG_KEY, bag),
  });

  async function add(product: PublicProduct, optionKey: string | undefined, qty = 1): Promise<BagResult> {
    const variantId = variantIdOf(product, optionKey);
    if (!variantId) return { ok: false, message: product.options ? "Choose an option first." : "That product isn't available." };
    try {
      const bag = await change.mutateAsync({ variantId, qty, mode: "add" });
      const notice = bag.notices.find((n) => n.variantId === variantId);
      if (!notice) return { ok: true };
      const { ok, text } = describeNotice(notice, notice.requested - qty);
      return ok ? { ok: true, ...(text ? { message: text } : {}) } : { ok: false, message: text };
    } catch (error) {
      return { ok: false, message: error instanceof Error ? error.message : "Something went wrong." };
    }
  }

  async function setQty(variantId: string, qty: number, before: number): Promise<BagResult> {
    try {
      const bag = await change.mutateAsync({ variantId, qty, mode: "set" });
      const notice = bag.notices.find((n) => n.variantId === variantId);
      const text = notice && qty > 0 ? describeNotice(notice, before).text : "";
      return { ok: true, ...(text ? { message: text } : {}) };
    } catch (error) {
      return { ok: false, message: error instanceof Error ? error.message : "Something went wrong." };
    }
  }

  /** Re-checks lapsed holds. Returns plain sentences for anything that changed. */
  async function recheck(names: Map<string, string>): Promise<string[]> {
    try {
      const bag = await refresh.mutateAsync();
      return bag.notices.map((n) => describeRefreshNotice(n, names.get(n.variantId) ?? "An item"));
    } catch {
      return [];
    }
  }

  return { add, setQty, recheck, pending: change.isPending };
}

/** The bag priced by the shared rules, against the catalogue the app already has. */
export function usePricedBag(catalogue: CatalogueResponse | undefined, bag: BagSnapshot | undefined) {
  return useMemo(() => {
    if (!catalogue || !bag) return null;
    const priced = new Catalogue({ categories: catalogue.categories, products: catalogue.products, schoolLists: [] }).priceBag(
      bag.lines.map((l) => ({ slug: l.productSlug, ...(l.option ? { option: l.option } : {}), qty: l.qty })),
      { held: true },
    );
    const variantOf = new Map(bag.lines.map((l) => [`${l.productSlug}--${l.option ?? ""}`, l.variantId]));
    return {
      ...priced,
      lines: priced.lines.map((line) => ({ ...line, variantId: variantOf.get(`${line.slug}--${line.option ?? ""}`) ?? "" })),
    };
  }, [catalogue, bag]);
}

/** Names for every SKU, for sentences about bag changes. */
export function skuNames(catalogue: CatalogueResponse | undefined): Map<string, string> {
  const names = new Map<string, string>();
  for (const p of catalogue?.products ?? []) {
    if (p.variantId) names.set(p.variantId, p.name);
    for (const o of p.options?.values ?? []) if (o.variantId) names.set(o.variantId, `${p.name} (${o.label})`);
  }
  return names;
}
