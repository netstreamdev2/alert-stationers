/**
 * Paying for an order: PayFast's page opens in a secure browser tab, and the store sends the shopper
 * back here on the app's own link. Coming back proves nothing. Only PayFast's verified notification
 * to the server marks an order paid, so until it lands the order says it's being confirmed, and
 * nobody is asked to pay a second time.
 */
import * as Linking from "expo-linking";
import * as WebBrowser from "expo-web-browser";
import { useSyncExternalStore } from "react";

/** After the shopper finishes on PayFast, its notification usually lands within seconds. */
const USUAL_MS = 45_000;
/** Long enough that something may be wrong: offer paying again, with a warning. */
const GIVE_UP_MS = 3 * 60_000;
/** They closed the page themselves, so we can't know whether they paid: look for a moment. */
const LOOK_MS = 12_000;

type Check = {
  startedAt: number;
  /** True when PayFast sent them back as finished, false when they just closed the page. */
  finished: boolean;
};

const checks = new Map<string, Check>();
const listeners = new Set<() => void>();

function setCheck(number: string, check: Check | null) {
  if (check) checks.set(number, check);
  else checks.delete(number);
  for (const listener of listeners) listener();
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => void listeners.delete(listener);
}

/** PayFast sent the shopper back as finished. Safe to call twice: the first time counts. */
export function paymentFinished(number: string) {
  if (!checks.get(number)?.finished) setCheck(number, { startedAt: Date.now(), finished: true });
}

/** Opens the payment page and waits until the shopper is back in the app. */
export async function openPayment(number: string, payUrl: string): Promise<void> {
  setCheck(number, null);
  const back = Linking.createURL(`orders/${number}`);
  const result = await WebBrowser.openAuthSessionAsync(payUrl, back, { createTask: false });
  if (result.type === "success") {
    if (Linking.parse(result.url).queryParams?.paying === "done") paymentFinished(number);
    return;
  }
  if (!checks.has(number)) setCheck(number, { startedAt: Date.now(), finished: false });
}

/**
 * Where an unpaid order's payment is at:
 * - "confirming": finished on PayFast, waiting for its notification
 * - "slow": the same, but it's taking longer than usual
 * - "overdue": so long that paying again has to be possible
 * - "looking": they closed the page, so check for a moment before offering to pay again
 */
export type PaymentStage = "confirming" | "slow" | "overdue" | "looking" | null;

export function usePaymentStage(number: string, now: number): PaymentStage {
  const check = useSyncExternalStore(subscribe, () => checks.get(number));
  if (!check) return null;
  const waited = now - check.startedAt;
  if (!check.finished) return waited < LOOK_MS ? "looking" : null;
  if (waited < USUAL_MS) return "confirming";
  return waited < GIVE_UP_MS ? "slow" : "overdue";
}
