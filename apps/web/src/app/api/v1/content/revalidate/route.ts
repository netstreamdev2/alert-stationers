import { verifyToken } from "@alert/content/signing";
import { revalidateTag } from "next/cache";
import { contentTag } from "@/lib/content";

/**
 * POST /api/v1/content/revalidate: the admin calls this right after publishing, with a token
 * signed by the shared secret, and the store drops its cached copy of that document so the next
 * request (and every open browser's live refresh) gets the new version.
 */
export async function POST(request: Request) {
  const body: unknown = await request.json().catch(() => null);
  const token = typeof body === "object" && body && "token" in body && typeof body.token === "string" ? body.token : "";
  const payload = verifyToken(token, "revalidate");
  if (!payload) return new Response(null, { status: 401 });

  revalidateTag(contentTag(payload.key), { expire: 0 });
  return new Response(null, { status: 204 });
}
