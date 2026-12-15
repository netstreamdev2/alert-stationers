/**
 * Runs once when the server starts. On a developer's machine, with NOTIFY_DISPATCH=poll, it sends
 * queued notices every 15 seconds, since the database's scheduler can't reach localhost. Production
 * never polls: the database calls /api/v1/notifications/dispatch instead.
 */
export async function register() {
  if (process.env.NEXT_RUNTIME !== "nodejs") return;
  if (process.env.NOTIFY_DISPATCH !== "poll" || process.env.VERCEL) return;
  const marker = globalThis as typeof globalThis & { __notifyPoll?: ReturnType<typeof setInterval> };
  if (marker.__notifyPoll) return;
  const { dispatchNotifications } = await import("./lib/notify-dispatch");
  let busy = false;
  marker.__notifyPoll = setInterval(() => {
    if (busy) return;
    busy = true;
    dispatchNotifications(50)
      .then((r) => {
        if (r.sent + r.failed + r.skipped > 0) console.log(`[notify] sent ${r.sent}, failed ${r.failed}, skipped ${r.skipped}`);
      })
      .catch((e: unknown) => console.error("[notify]", e instanceof Error ? e.message : e))
      .finally(() => {
        busy = false;
      });
  }, 15_000);
}
