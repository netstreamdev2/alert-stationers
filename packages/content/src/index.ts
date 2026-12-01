/** CMS content contract shared by the admin (editing), the web store and the app (rendering). */
export * from "./brand";
export * from "./home";
export * from "./home-default";

/** Parses a published body; anything invalid or missing falls back to the given default. */
export function parseOr<T>(schema: { safeParse(v: unknown): { success: true; data: T } | { success: false } }, body: unknown, fallback: T): T {
  const result = schema.safeParse(body);
  return result.success ? result.data : fallback;
}
