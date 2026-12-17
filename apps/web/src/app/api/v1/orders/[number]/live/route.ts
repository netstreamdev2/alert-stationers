import type { Database } from "@alert/db/types";
import { createClient } from "@supabase/supabase-js";
import { shopperDb } from "@/lib/shopper";

/**
 * A live line to one order, for the order page: "changed" whenever the order moves on, an item goes
 * missing, a choice is made or money comes back (each of those touches the order row). The page
 * then re-renders on the server.
 *
 * The shopper's session is in httpOnly cookies, so the browser can't open a database socket itself;
 * the server listens on its behalf, as the shopper, so Row Level Security still decides what it may
 * hear. The line closes before the session token expires and the browser reconnects with a fresh one.
 */
const MAX_OPEN_MS = 4 * 60 * 1000;
const PING_MS = 25 * 1000;

export async function GET(request: Request, { params }: { params: Promise<{ number: string }> }) {
  const { number } = await params;
  if (!/^AS-\d{6,9}$/.test(number)) return new Response("Not found", { status: 404 });

  const db = await shopperDb();
  const {
    data: { session },
  } = await db.auth.getSession();
  if (!session) return new Response("Sign in", { status: 401 });
  // Read as the shopper, and only their own: the database checks the token, and verified staff
  // (who may read every order) still only follow their own orders here.
  const { data: order } = await db.from("orders").select("id").eq("number", number).eq("user_id", session.user.id).maybeSingle();
  if (!order) return new Response("Not found", { status: 404 });

  const live = createClient<Database>(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  });
  await live.realtime.setAuth(session.access_token);
  const expiresInMs = (session.expires_at ?? 0) * 1000 - Date.now() - 30_000;
  const openFor = Math.max(5_000, Math.min(MAX_OPEN_MS, expiresInMs));

  const encoder = new TextEncoder();
  let cleanup = () => {};
  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      let closed = false;
      const write = (text: string) => {
        if (!closed) controller.enqueue(encoder.encode(text));
      };
      const channel = live
        .channel(`order-${order.id}`)
        .on("postgres_changes", { event: "UPDATE", schema: "public", table: "orders", filter: `id=eq.${order.id}` }, () =>
          write("data: changed\n\n"),
        )
        // The courier's updates (a driver assigned, at the hub) don't always change the order itself.
        .on("postgres_changes", { event: "*", schema: "public", table: "shipments", filter: `order_id=eq.${order.id}` }, () =>
          write("data: changed\n\n"),
        )
        .subscribe((status) => {
          if (status === "SUBSCRIBED") write("data: ready\n\n");
        });
      const ping = setInterval(() => write(": ping\n\n"), PING_MS);
      const stop = setTimeout(() => cleanup(), openFor);
      cleanup = () => {
        if (closed) return;
        closed = true;
        clearInterval(ping);
        clearTimeout(stop);
        void live.removeChannel(channel);
        try {
          controller.close();
        } catch {
          // Already closed by the browser going away.
        }
      };
      request.signal.addEventListener("abort", () => cleanup());
      // Tell the browser how soon to come back after the line closes.
      write("retry: 2000\n\n");
    },
    cancel() {
      cleanup();
    },
  });

  return new Response(stream, {
    headers: {
      "Content-Type": "text/event-stream; charset=utf-8",
      "Cache-Control": "no-cache, no-store, no-transform",
      Connection: "keep-alive",
      "X-Accel-Buffering": "no",
    },
  });
}
