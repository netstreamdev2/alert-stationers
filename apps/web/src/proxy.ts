import type { Database } from "@alert/db/types";
import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";

/**
 * Keeps an existing shopper session fresh (access tokens last an hour) before pages render, since
 * server components can't write cookies. It never creates sessions: a guest session starts on the
 * first bag action. Requests without a session cookie pass straight through.
 */
export async function proxy(request: NextRequest) {
  const hasSession = request.cookies.getAll().some((c) => c.name.startsWith("sb-") && c.name.includes("-auth-token"));
  if (!hasSession) return NextResponse.next();

  let response = NextResponse.next({ request });
  const db = createServerClient<Database>(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!, {
    cookieOptions: { httpOnly: true, sameSite: "lax", secure: process.env.NODE_ENV === "production", path: "/" },
    cookies: {
      getAll: () => request.cookies.getAll(),
      setAll: (toSet) => {
        for (const { name, value } of toSet) request.cookies.set(name, value);
        response = NextResponse.next({ request });
        for (const { name, value, options } of toSet) response.cookies.set(name, value, options);
      },
    },
  });
  // Verifies the token and refreshes it when it's close to expiring.
  await db.auth.getClaims();
  return response;
}

export const config = {
  // Pages and actions only: not static files, images or the public catalogue API.
  matcher: ["/((?!_next/static|_next/image|brand/|seed/|api/v1/catalogue|favicon.ico).*)"],
};
