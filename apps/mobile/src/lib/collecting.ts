/**
 * Collecting an order at the counter, for staff. The database finds the order from the code, counts
 * wrong ones, and only hands over an order whose code this person has just checked.
 */
import { collectLookupSchema } from "@alert/db/collect";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { db } from "./supabase";

export function useCollectLookup() {
  return useMutation({
    mutationFn: async (code: string) => {
      const { data, error } = await db.rpc("collect_lookup", { p_code: code.trim().slice(0, 80) });
      const answer = collectLookupSchema.safeParse(data);
      if (error || !answer.success) throw new Error("We couldn't check the code. Check the connection.");
      return answer.data;
    },
  });
}

export function useHandOver() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: async (orderId: string) => {
      const { error } = await db.rpc("order_hand_over", { p_order: orderId });
      // The database's reasons are written for staff ("It isn't packed yet").
      if (error) throw new Error(error.code === "PT403" || error.code === "PT409" ? `${error.message}.` : "That didn't go through. Try again.");
    },
    onSettled: () => client.invalidateQueries({ queryKey: ["pick-queue"] }),
  });
}
