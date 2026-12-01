import { HOME_KEY, homeDocumentSchema } from "@alert/content";
import { verifyToken } from "@alert/content/signing";
import type { Metadata } from "next";
import { connection } from "next/server";
import { Suspense } from "react";
import { HomeSections } from "@/components/home/sections";
import { Label } from "@/components/ui";
import { serviceDb } from "@/lib/supabase-service";

export const metadata: Metadata = { title: "Preview", robots: { index: false, follow: false } };

/**
 * The admin's live preview of an unpublished home page. Only renders with a short-lived token the
 * admin signed for one exact draft revision; anything else gets a plain refusal. Only the admin
 * origin may frame this page (see next.config headers). Links are inert: it's for looking at.
 */
async function Preview({ searchParams }: { searchParams: Promise<{ t?: string | string[] }> }) {
  await connection();
  const { t } = await searchParams;
  const payload = typeof t === "string" ? verifyToken(t, "preview") : null;
  if (!payload || payload.key !== HOME_KEY) {
    return <Notice title="This preview link has expired.">Open the page again from the admin.</Notice>;
  }

  const { data: draft } = await serviceDb()
    .from("content_drafts")
    .select("body, revision")
    .eq("document_key", payload.key)
    .eq("revision", payload.revision)
    .maybeSingle();
  if (!draft) {
    return <Notice title="A newer save replaced this preview.">It will refresh in a moment.</Notice>;
  }

  const parsed = homeDocumentSchema.safeParse(draft.body);
  if (!parsed.success) {
    return (
      <Notice title="This draft can't be shown yet.">
        {parsed.error.issues.slice(0, 5).map((issue) => (
          <span key={issue.path.join(".")} className="block">
            {issue.message}
          </span>
        ))}
      </Notice>
    );
  }

  return (
    <div inert>
      <HomeSections doc={parsed.data} />
    </div>
  );
}

function Notice({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="shell py-24">
      <Label>Preview</Label>
      <p className="type-display mt-3 text-3xl font-extrabold">{title}</p>
      <p className="mt-2 text-muted">{children}</p>
    </div>
  );
}

export default function PreviewHomePage({ searchParams }: { searchParams: Promise<{ t?: string | string[] }> }) {
  return (
    <Suspense fallback={<div className="shell py-24" aria-busy="true" />}>
      <Preview searchParams={searchParams} />
    </Suspense>
  );
}
