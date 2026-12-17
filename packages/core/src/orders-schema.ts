/**
 * Validation for checkout input and stored orders (server side: carries Zod).
 */
import { z } from "zod";
import { addressSchema } from "./address-schema";
import { bagLineSchema } from "./bag";

export { addressSchema };

const phone = z
  .string()
  .transform((s) => s.replace(/[\s()-]/g, ""))
  .pipe(z.string().regex(/^(\+27|0)[1-8]\d{8}$/, "Enter a South African phone number, e.g. 082 123 4567"));

export const contactSchema = z.object({
  name: z.string().trim().min(2, "Enter your name").max(60),
  phone,
  email: z.union([z.email("Enter a valid email").max(120), z.literal("")]).optional(),
});

export const checkoutSchema = z
  .object({
    method: z.enum(["courier", "collect"]),
    // The real checkout sends "payfast"; the proof-of-concept prototype still sends its demo methods.
    payment: z.enum(["card", "eft", "payfast"]),
    contact: contactSchema,
    address: addressSchema.optional(),
    /** Put the wallet towards this order. The server decides how much, from the balance it reads. */
    useWallet: z.boolean().optional(),
    /** The store a collection order is collected from. The server checks it offers collection. */
    storeId: z.string().uuid().optional(),
    /** Courier orders: the courier's sealed answer about the address, from the delivery check. */
    deliveryCheck: z.string().max(1000).optional(),
    /**
     * Courier orders: the delivery charge the shopper was shown. The server works it out again and
     * refuses, with the new figure, if they differ; it never charges what the shopper didn't see.
     */
    expectedDeliveryCents: z.number().int().nonnegative().max(10_000_000).optional(),
  })
  .refine((v) => v.method === "collect" || v.address, { message: "Enter a delivery address", path: ["address"] });

/** The real checkout (web and app): a collection names its store. The demo prototype has no stores. */
export const orderDetailsSchema = checkoutSchema.refine((v) => v.method === "courier" || v.storeId, {
  message: "Choose a store to collect from",
  path: ["storeId"],
});

export const appCheckoutSchema = z.object({
  details: checkoutSchema,
  lines: z.array(bagLineSchema).min(1).max(60),
});

const iso = z.iso.datetime();

export const storedOrderSchema = z.object({
  id: z.string().regex(/^AS-\d{6}$/),
  channel: z.enum(["web", "app"]),
  placedAt: iso,
  method: z.enum(["courier", "collect"]),
  payment: z.enum(["card", "eft", "payfast"]),
  contact: z.object({ name: z.string(), phone: z.string(), email: z.string().optional() }),
  address: addressSchema.optional(),
  lines: z.array(
    z.object({
      slug: z.string(),
      option: z.string().optional(),
      optionLabel: z.string().optional(),
      name: z.string(),
      qty: z.number().int().positive(),
      unitPriceCents: z.number().int().nonnegative(),
    }),
  ),
  subtotalCents: z.number().int().nonnegative(),
  deliveryCents: z.number().int().nonnegative(),
  totalCents: z.number().int().nonnegative(),
  paidAt: iso.optional(),
  failedAt: iso.optional(),
  cancelledAt: iso.optional(),
  advances: z.array(iso).max(10),
});

export type CheckoutInput = z.input<typeof checkoutSchema>;

/** First error message per field, keyed like "contact.phone". */
export function fieldErrors(error: z.ZodError): Record<string, string> {
  const out: Record<string, string> = {};
  for (const issue of error.issues) {
    const key = issue.path.join(".");
    if (!(key in out)) out[key] = issue.message;
  }
  return out;
}
