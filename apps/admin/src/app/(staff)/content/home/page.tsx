import { HOME_KEY, defaultHome, homeDocumentSchema, type HomeDocument } from "@alert/content";
import { signToken } from "@alert/content/signing";
import { formatRand, priceRangeCents, products, schoolLists } from "@alert/core";
import type { Metadata } from "next";
import { requireStaff } from "@/lib/staff";
import { staffDb } from "@/lib/supabase/server";
import { Builder } from "./builder";

export const metadata: Metadata = { title: "Home page" };

/**
 * The home page builder. Starts from the saved draft; if there's none, from the live version; if
 * nothing's been published, from the built-in page. Only public product fields reach the browser.
 */
export default async function HomeContentPage() {
  await requireStaff(["content_editor"]);
  const db = await staffDb();

  const [{ data: draft }, { data: doc }, { data: live }] = await Promise.all([
    db.from("content_drafts").select("body, revision").eq("document_key", HOME_KEY).maybeSingle(),
    db.from("content_documents").select("published_version, published_at").eq("key", HOME_KEY).maybeSingle(),
    db.rpc("content_published", { p_key: HOME_KEY }),
  ]);

  // A draft may be unfinished, so it's shown as saved; the editor marks what needs fixing.
  let initialDoc: HomeDocument = defaultHome;
  if (draft && typeof draft.body === "object" && draft.body !== null && Array.isArray((draft.body as { sections?: unknown }).sections)) {
    initialDoc = draft.body as unknown as HomeDocument;
  } else {
    const parsed = homeDocumentSchema.safeParse(live?.[0]?.body);
    if (parsed.success) initialDoc = parsed.data;
  }
  const revision = draft?.revision ?? 0;

  const options = {
    products: products.map((p) => {
      const range = priceRangeCents(p);
      return {
        slug: p.slug,
        name: p.name,
        brand: p.brand,
        price: range.min === range.max ? formatRand(range.min) : `from ${formatRand(range.min)}`,
        image: p.image ?? null,
        special: Boolean(p.special?.endsAt),
      };
    }),
    schoolLists: schoolLists.map((l) => ({ slug: l.slug, label: `${l.school}, ${l.grade}` })),
    mediaBase: `${process.env.NEXT_PUBLIC_SUPABASE_URL}/storage/v1/object/public`,
  };

  return (
    <Builder
      key={revision}
      initialDoc={initialDoc}
      initialRevision={revision}
      initialPreviewToken={revision > 0 ? signToken({ purpose: "preview", key: HOME_KEY, revision }, 30 * 60) : null}
      published={doc?.published_version && doc.published_at ? { version: doc.published_version, at: doc.published_at } : null}
      webOrigin={process.env.WEB_ORIGIN ?? "http://localhost:3000"}
      options={options}
    />
  );
}
