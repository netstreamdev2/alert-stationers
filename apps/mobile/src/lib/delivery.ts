/**
 * What courier delivery costs the bag, from the store's server (POST /api/v1/delivery): the bag's
 * estimate, and at checkout the courier's answer about the address, sealed for the order to carry.
 * The app only shows these; the server works out what an order is charged, and refuses one whose
 * delivery isn't what the shopper saw. Every answer is parsed through the shared schema.
 */
import { deliveryAnswerSchema, type DeliveryAnswer } from "@alert/core/delivery-schema";
import type { Address } from "@alert/core/orders";
import { useQuery } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { API_ORIGIN, ApiError } from "./api";
import { db } from "./supabase";

const REQUEST_TIMEOUT_MS = 15_000;

/** A refusal the shopper should read (signed out, too many checks), as the server worded it. */
export class DeliveryRefused extends Error {}

export async function fetchDelivery(address?: Address, signal?: AbortSignal): Promise<DeliveryAnswer> {
  const { data } = await db.auth.getSession();
  const token = data.session?.access_token;
  if (!token) throw new DeliveryRefused("There's no bag to price yet.");
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
  const onAbort = () => controller.abort();
  signal?.addEventListener("abort", onAbort);
  let response: Response;
  try {
    response = await fetch(`${API_ORIGIN}/api/v1/delivery`, {
      method: "POST",
      headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json", Accept: "application/json" },
      body: JSON.stringify(address ? { address } : {}),
      signal: controller.signal,
    });
  } catch (error) {
    if (controller.signal.aborted && !signal?.aborted) throw new ApiError("timeout", "The server took too long to answer");
    throw new ApiError("offline", error instanceof Error ? error.message : "Network request failed");
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener("abort", onAbort);
  }
  const body: unknown = await response.json().catch(() => undefined);
  if (response.status === 401 || response.status === 422 || response.status === 429) {
    const message = typeof body === "object" && body && "error" in body && typeof body.error === "string" ? body.error : "Please try again.";
    throw new DeliveryRefused(message.slice(0, 200));
  }
  if (!response.ok) throw new ApiError("server", `Server answered ${response.status}`);
  const parsed = deliveryAnswerSchema.safeParse(body);
  if (!parsed.success) throw new ApiError("bad-data", "The server sent data this app can't read");
  return parsed.data;
}

/** A key for the bag's contents: the estimate is asked again whenever it changes. */
export function bagKey(lines: readonly { variantId: string; qty: number }[] | undefined): string | null {
  if (!lines || lines.length === 0) return null;
  return lines.map((l) => `${l.variantId}:${l.qty}`).join(",");
}

/** The bag's delivery estimate, before an address is known. */
export function useDeliveryEstimate(bag: string | null) {
  return useQuery({
    queryKey: ["delivery", bag],
    enabled: bag !== null,
    queryFn: ({ signal }) => fetchDelivery(undefined, signal),
    staleTime: 60_000,
  });
}

/** Complete enough to ask the courier about (the server checks it properly). */
export function addressReady(a: Address): boolean {
  return a.street.trim().length >= 3 && a.suburb.trim().length >= 2 && a.city.trim().length >= 2 && /^\d{4}$/.test(a.postalCode.trim());
}

export const addressKey = (a: Address) =>
  [a.street, a.suburb, a.city, a.province, a.postalCode].map((v) => v.trim().replace(/\s+/g, " ").toLowerCase()).join("|");

/** The courier's answer for an address, for a signed-in shopper's bag. */
export function useDeliveryCheck(address: Address | null, bag: string | null) {
  return useQuery({
    queryKey: ["delivery-check", bag, address ? addressKey(address) : null],
    enabled: address !== null && bag !== null,
    queryFn: ({ signal }) => fetchDelivery(address!, signal),
    // The sealed answer lasts 30 minutes on the server; ask again well before.
    staleTime: 10 * 60_000,
    gcTime: 20 * 60_000,
    retry: false,
  });
}

/** `value`, once it has stopped changing for `ms`. */
export function useSettled<T>(value: T, ms: number): T {
  const [settled, setSettled] = useState(value);
  useEffect(() => {
    const timer = setTimeout(() => setSettled(value), ms);
    return () => clearTimeout(timer);
  }, [value, ms]);
  return settled;
}
