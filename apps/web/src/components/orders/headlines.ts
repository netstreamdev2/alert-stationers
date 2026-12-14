/** What each order status says to the shopper, as a headline (tracker and account overview). */
export const ORDER_HEADLINES: Record<string, string> = {
  "awaiting-payment": "Waiting for payment",
  "payment-failed": "Payment declined",
  cancelled: "This order was cancelled",
  paid: "We've got your order",
  packed: "Packed and ready",
  shipped: "With the courier",
  "out-for-delivery": "Out for delivery today",
  delivered: "Delivered",
  ready: "Ready for collection",
  collected: "Collected. Enjoy!",
};
