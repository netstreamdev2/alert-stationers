import type { Database } from "@alert/db/types";
import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import { ADMIN_AUTH_COOKIE } from "@/lib/supabase/cookie";

/**
 * Runs before every admin page: refreshes the session cookie and sends anyone without a session
 * to sign-in. It's a first gate only; every page and action checks staff role and MFA again on the
 * server (requireStaff), and the database checks them a third time.
 */
export async function proxy(request: NextRequest) {
  let response = NextResponse.next({ request });
  const db = createServerClient<Database>(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!,
    {
      cookieOptions: { name: ADMIN_AUTH_COOKIE },
      cookies: {
        getAll: () => request.cookies.getAll(),
        setAll: (toSet) => {
          for (const { name, value } of toSet) request.cookies.set(name, value);
          response = NextResponse.next({ request });
          for (const { name, value, options } of toSet) response.cookies.set(name, value, options);
        },
      },
    },
  );

  // getUser() verifies the token with Supabase Auth; never trust an unverified session here.
  const {
    data: { user },
  } = await db.auth.getUser();

  const path = request.nextUrl.pathname;
  if (!user && path !== "/sign-in") {
    const url = request.nextUrl.clone();
    url.pathname = "/sign-in";
    url.search = "";
    return NextResponse.redirect(url);
  }
  return response;
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|brand/|favicon.ico).*)"],
};
