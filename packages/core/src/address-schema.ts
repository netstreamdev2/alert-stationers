/**
 * A South African delivery address, as checkout takes it and orders store it. Light (Zod only), so
 * the delivery contract can share it without loading the catalogue.
 */
import { z } from "zod";
import { SA_PROVINCES } from "./orders";

export const addressSchema = z.object({
  street: z.string().trim().min(3, "Enter a street address").max(100),
  suburb: z.string().trim().min(2, "Enter a suburb").max(60),
  city: z.string().trim().min(2, "Enter a city or town").max(60),
  province: z.enum(SA_PROVINCES, "Choose a province"),
  postalCode: z
    .string()
    .trim()
    .regex(/^\d{4}$/, "Postal codes have 4 digits"),
});
