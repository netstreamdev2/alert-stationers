/**
 * Links that open the shopper's app from a page shown over it. Built here from the order number only,
 * never taken from the address or the app, so a payment page can't be made to send anyone elsewhere.
 */
const APP_SCHEME = "alertstationers";

/**
 * The order's screen in the app. `done` means PayFast sent the shopper back as finished; the app then
 * says the payment is being confirmed. It proves nothing: only PayFast's notification marks it paid.
 */
export function appOrderLink(orderNumber: string, { done = false }: { done?: boolean } = {}): string {
  return `${APP_SCHEME}://orders/${encodeURIComponent(orderNumber)}${done ? "?paying=done" : ""}`;
}
