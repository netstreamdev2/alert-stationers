import type { Database } from "@alert/db/types";

/**
 * Shared plumbing for the admin's forms: what an action returns, reading and checking form fields,
 * rands ↔ cents, SA time ↔ UTC, and plain-language database errors. The database checks every value
 * again (types, ranges, roles), so these checks exist to give staff a clear message, not to guard.
 */

export type StaffRole = Database["public"]["Enums"]["staff_role"];
export type FormState = { ok: boolean; message: string } | null;

export const ROLE_NAMES: Record<StaffRole, string> = {
  owner: "Owner",
  content_editor: "Content editor",
  stock_manager: "Stock manager",
  order_handler: "Orders",
};

/** True when `role` may do work that needs one of `roles`. Owners can do everything. */
export function can(role: StaffRole, roles: readonly StaffRole[]): boolean {
  return role === "owner" || roles.includes(role);
}

/** A value a person typed that can't be used; its message is shown on the form. */
export class Invalid extends Error {}

/** Runs a form action, turning an Invalid into the form's error message. Anything else (redirects included) passes through. */
export async function guard(run: () => Promise<FormState>): Promise<FormState> {
  try {
    return await run();
  } catch (error) {
    if (error instanceof Invalid) return { ok: false, message: error.message };
    throw error;
  }
}

export function text(form: FormData, name: string, { label = name, max = 200, required = true } = {}): string {
  const value = String(form.get(name) ?? "").trim();
  if (required && !value) throw new Invalid(`${label} is required.`);
  if (value.length > max) throw new Invalid(`${label} can be at most ${max} characters.`);
  return value;
}

export function optionalText(form: FormData, name: string, opts: { label?: string; max?: number } = {}): string | null {
  return text(form, name, { ...opts, required: false }) || null;
}

export function int(form: FormData, name: string, { label = name, min = 0, max = 1_000_000 } = {}): number {
  const raw = String(form.get(name) ?? "").trim();
  if (!/^-?\d+$/.test(raw)) throw new Invalid(`${label} must be a whole number.`);
  const value = Number(raw);
  if (value < min || value > max) throw new Invalid(`${label} must be between ${min} and ${max}.`);
  return value;
}

export function optionalInt(form: FormData, name: string, opts: { label?: string; min?: number; max?: number } = {}): number | null {
  return String(form.get(name) ?? "").trim() === "" ? null : int(form, name, opts);
}

export function checked(form: FormData, name: string): boolean {
  return form.get(name) === "on";
}

/** "12.50", "R12,50" or "1 299" → cents. Never through a float: the rands and cents are read as whole numbers. */
export function randToCents(input: string): number | null {
  const cleaned = input.replace(/[R\s]/gi, "").replace(",", ".");
  const match = /^(\d{1,7})(?:\.(\d{1,2}))?$/.exec(cleaned);
  if (!match) return null;
  return Number(match[1]) * 100 + Number((match[2] ?? "0").padEnd(2, "0"));
}

export function money(form: FormData, name: string, { label = name } = {}): number {
  const cents = randToCents(String(form.get(name) ?? ""));
  if (cents === null || cents <= 0) throw new Invalid(`${label} must be an amount in rand, like 49.99.`);
  return cents;
}

export function optionalMoney(form: FormData, name: string, opts: { label?: string } = {}): number | null {
  return String(form.get(name) ?? "").trim() === "" ? null : money(form, name, opts);
}

/** Cents as a form value: 4999 → "49.99". */
export function centsInput(cents: number | null | undefined): string {
  if (cents === null || cents === undefined) return "";
  return `${Math.floor(cents / 100)}.${String(cents % 100).padStart(2, "0")}`;
}

/** South Africa has no daylight saving: SA time is always UTC+2. */
const SA_OFFSET = "+02:00";

/** A datetime-local value, read as SA time → an ISO timestamp in UTC. */
export function optionalSaTime(form: FormData, name: string, { label = name } = {}): string | null {
  const raw = String(form.get(name) ?? "").trim();
  if (!raw) return null;
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(raw)) throw new Invalid(`${label} isn't a valid date and time.`);
  const at = new Date(`${raw}:00${SA_OFFSET}`);
  if (Number.isNaN(at.getTime())) throw new Invalid(`${label} isn't a valid date and time.`);
  return at.toISOString();
}

/** An ISO timestamp → a datetime-local value in SA time. */
export function saTimeInput(iso: string | null | undefined): string {
  if (!iso) return "";
  const d = new Date(Date.parse(iso) + 2 * 60 * 60 * 1000);
  return d.toISOString().slice(0, 16);
}

export function slugField(form: FormData, name: string, { label = "Slug" } = {}): string {
  const value = text(form, name, { label, max: 80 }).toLowerCase();
  if (!/^[a-z0-9]+(-[a-z0-9]+)*$/.test(value)) throw new Invalid(`${label} can use lowercase letters, numbers and single dashes only.`);
  return value;
}

/** "A Name Like This" → "a-name-like-this". */
export function slugify(value: string): string {
  return value
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 80);
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
export function uuid(value: unknown): string {
  if (typeof value !== "string" || !UUID.test(value)) throw new Invalid("Something went wrong. Reload the page and try again.");
  return value;
}

/** A database refusal, in words staff can act on. */
export function dbMessage(error: { code?: string; message?: string } | null): string {
  switch (error?.code) {
    case "23505":
      return "That's already used by something else. Choose another.";
    case "23503":
      return "It's still used elsewhere (an order, a list or stock), so it can't be removed. Archive it instead.";
    case "23514":
    case "22P02":
    case "23502":
      return "One of the values isn't allowed. Check the fields and try again.";
    case "42501":
      return "Your role can't make this change.";
    case "PT409":
      return "Someone else just changed this. Reload and try again.";
    default:
      return "Couldn't save. Try again.";
  }
}
