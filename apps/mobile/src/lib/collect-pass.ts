/**
 * The collection pass in the app: the 8-digit code comes from the store's server (it's derived
 * there with a secret, never stored), and the PDFs (pass and invoice) download with the shopper's
 * token into the app's private cache, then open the share sheet to save, print or send.
 */
import { collectPassSchema, type CollectPass } from "@alert/core/stores";
import { useQuery } from "@tanstack/react-query";
import { File, Paths } from "expo-file-system";
import * as Sharing from "expo-sharing";
import { API_ORIGIN } from "./api";
import type { AppOrder } from "./orders";
import { db } from "./supabase";

const COLLECTABLE = new Set(["paid", "packing", "packed", "ready"]);

export function canCollect(order: AppOrder): boolean {
  return order.method === "collect" && Boolean(order.paidAt) && COLLECTABLE.has(order.status ?? "");
}

async function token(): Promise<string> {
  const { data } = await db.auth.getSession();
  const access = data.session?.access_token;
  if (!access) throw new Error("Sign in again to see this.");
  return access;
}

export function useCollectPass(order: AppOrder | undefined) {
  return useQuery({
    queryKey: ["collect-pass", order?.id],
    enabled: order !== undefined && canCollect(order),
    staleTime: Infinity,
    queryFn: async ({ signal }): Promise<CollectPass> => {
      const response = await fetch(`${API_ORIGIN}/api/v1/orders/${encodeURIComponent(order!.id)}/collect`, {
        headers: { Authorization: `Bearer ${await token()}`, Accept: "application/json" },
        signal,
      });
      const parsed = collectPassSchema.safeParse(await response.json().catch(() => null));
      if (!response.ok || !parsed.success) throw new Error("We couldn’t load your collection code.");
      return parsed.data;
    },
  });
}

/** Download one of the order's PDFs and open the share sheet with it. */
export async function shareOrderPdf(number: string, kind: "collect-pass" | "invoice"): Promise<void> {
  const file = new File(Paths.cache, `${kind === "invoice" ? "Invoice" : "Collection-pass"}-${number}.pdf`);
  if (file.exists) file.delete();
  const saved = await File.downloadFileAsync(`${API_ORIGIN}/api/v1/orders/${encodeURIComponent(number)}/${kind}`, file, {
    headers: { Authorization: `Bearer ${await token()}` },
  }).catch(() => null);
  if (!saved) throw new Error("We couldn’t get the PDF. Check your connection and try again.");
  if (!(await Sharing.isAvailableAsync())) throw new Error("Sharing isn’t available on this phone.");
  await Sharing.shareAsync(saved.uri, {
    mimeType: "application/pdf",
    UTI: "com.adobe.pdf",
    dialogTitle: kind === "invoice" ? `Invoice ${number}` : `Collection pass ${number}`,
  });
}
