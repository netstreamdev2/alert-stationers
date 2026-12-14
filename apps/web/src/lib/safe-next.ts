/** Where to send a shopper after signing in: only a path in this store, never another site (no open redirects). */
export function safeNext(value: unknown): string {
  return typeof value === "string" && /^\/(?![/\\])[A-Za-z0-9\-._~/?#=&%]*$/.test(value) ? value : "/";
}
