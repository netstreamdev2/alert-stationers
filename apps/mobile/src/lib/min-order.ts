/**
 * The shop's minimum order (goods incl. VAT, before delivery), owner-set in the admin. The bag and
 * checkout show how far off a bag is; the server refuses an order under it whatever this says.
 */
import { orderMinimum, type OrderMinimum } from "@alert/core/pricing";
import { useQuery } from "@tanstack/react-query";
import { db } from "./supabase";

export function useMinOrderCents() {
  return useQuery({
    queryKey: ["min-order"],
    staleTime: 60_000,
    queryFn: async () => {
      const { data, error } = await db.from("shop_settings").select("min_order_cents").maybeSingle();
      if (error || !data) throw new Error("We couldn't load the shop's rules.");
      return data.min_order_cents;
    },
  });
}

/** Where a bag stands; undefined until both the minimum and the bag's total are known. */
export function useOrderMinimum(subtotalCents: number | undefined): OrderMinimum | undefined {
  const min = useMinOrderCents();
  if (min.data === undefined || subtotalCents === undefined) return undefined;
  return orderMinimum(subtotalCents, min.data);
}
