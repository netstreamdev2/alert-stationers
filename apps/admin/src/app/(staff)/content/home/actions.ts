"use server";

import { randomUUID } from "node:crypto";
import { HOME_KEY, HOME_SCHEMA_VERSION, homeDocumentSchema, type HomeDocument, type ImageRef } from "@alert/content";
import { signToken } from "@alert/content/signing";
import { findProduct, findSchoolList } from "@alert/core";
import type { Json } from "@alert/db/types";
import sharp, { type Metadata } from "sharp";
import { requireStaff } from "@/lib/staff";
import { staffDb } from "@/lib/supabase/server";

export type Result<T> = { ok: true; data: T } | { ok: false; error: string; conflict?: boolean; problems?: string[] };

const MAX_DRAFT_BYTES = 256 * 1024;
const PREVIEW_TTL_SECONDS = 30 * 60;

const previewToken = (revision: number) => signToken({ purpose: "preview", key: HOME_KEY, revision }, PREVIEW_TTL_SECONDS);

/** Autosave. Drafts may be unfinished, so only the size and shape are checked here; publishing checks everything. */
export async function saveHomeDraft(
  body: unknown,
  expectedRevision: number,
): Promise<Result<{ revision: number; previewToken: string }>> {
  await requireStaff(["content_editor"]);
  if (typeof body !== "object" || body === null || Array.isArray(body)) return { ok: false, error: "That draft isn't a page." };
  if (Buffer.byteLength(JSON.stringify(body)) > MAX_DRAFT_BYTES) return { ok: false, error: "This page is too big to save." };
  if (!Number.isInteger(expectedRevision) || expectedRevision < 0) return { ok: false, error: "Reload the page and try again." };

  const db = await staffDb();
  const { data: revision, error } = await db.rpc("cms_save_draft", {
    p_key: HOME_KEY,
    p_body: body as Json,
    p_schema_version: HOME_SCHEMA_VERSION,
    p_expected_revision: expectedRevision,
  });
  if (error) {
    const conflict = error.code === "PT409";
    return { ok: false, conflict, error: conflict ? "Someone else saved this page while you were editing." : "Couldn't save. Check your connection." };
  }
  return { ok: true, data: { revision, previewToken: previewToken(revision) } };
}

export async function refreshPreviewToken(revision: number): Promise<string> {
  await requireStaff(["content_editor"]);
  return previewToken(revision);
}

/** Things the schema can't see: products, lists and images that must exist right now. */
async function referenceProblems(doc: HomeDocument): Promise<string[]> {
  const problems: string[] = [];
  const images: string[] = [];
  doc.sections.forEach((section, index) => {
    const where = `Section ${index + 1}`;
    switch (section.type) {
      case "hero": {
        const deal = findProduct(section.deal.product);
        if (!deal?.special?.endsAt) problems.push(`${where}: the deal product must be on a timed special.`);
        if (!findSchoolList(section.schoolList)) problems.push(`${where}: that school list no longer exists.`);
        break;
      }
      case "products":
        for (const slug of section.products) if (!findProduct(slug)) problems.push(`${where}: a product on this shelf no longer exists.`);
        break;
      case "appPromo":
        if (!findSchoolList(section.schoolList)) problems.push(`${where}: that school list no longer exists.`);
        break;
      case "banner":
        if (section.image) images.push(section.image.path);
        break;
    }
  });
  if (images.length > 0) {
    const db = await staffDb();
    const { data } = await db.from("media_assets").select("path").in("path", images);
    const found = new Set((data ?? []).map((row) => row.path));
    if (images.some((path) => !found.has(path))) problems.push("A banner image is missing from the media library. Upload it again.");
  }
  return problems;
}

/** Tells the store a new version is live, so it drops its cached copy. Never fails the publish. */
async function notifyStore(version: number): Promise<boolean> {
  try {
    const response = await fetch(`${process.env.WEB_ORIGIN}/api/v1/content/revalidate`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ token: signToken({ purpose: "revalidate", key: HOME_KEY, revision: version }, 60) }),
      signal: AbortSignal.timeout(5000),
      cache: "no-store",
    });
    return response.ok;
  } catch {
    return false;
  }
}

export async function publishHome(revision: number, note: string): Promise<Result<{ version: number; storeUpdated: boolean }>> {
  await requireStaff(["content_editor"]);
  const db = await staffDb();
  const { data: draft } = await db.from("content_drafts").select("body, revision").eq("document_key", HOME_KEY).maybeSingle();
  if (!draft || draft.revision !== revision) {
    return { ok: false, conflict: true, error: "The draft changed since you last saw it. Review it, then publish again." };
  }

  const parsed = homeDocumentSchema.safeParse(draft.body);
  if (!parsed.success) return { ok: false, error: "Some fields need attention before this can go live." };
  const problems = await referenceProblems(parsed.data);
  if (problems.length > 0) return { ok: false, error: "Some things this page points to have changed.", problems };

  const cleanNote = note.trim().slice(0, 200) || null;
  const { data: version, error } = await db.rpc("cms_publish", { p_key: HOME_KEY, p_expected_revision: revision, p_note: cleanNote ?? undefined });
  if (error) {
    return error.code === "PT409"
      ? { ok: false, conflict: true, error: "The draft changed since you last saw it. Review it, then publish again." }
      : { ok: false, error: "Couldn't publish. Nothing changed on the store." };
  }
  return { ok: true, data: { version, storeUpdated: await notifyStore(version) } };
}

export interface VersionRow {
  version: number;
  createdAt: string;
  note: string | null;
  by: string;
}

export async function listHomeVersions(): Promise<VersionRow[]> {
  await requireStaff(["content_editor"]);
  const db = await staffDb();
  const { data } = await db
    .from("content_versions")
    .select("version, created_at, note, created_by")
    .eq("document_key", HOME_KEY)
    .order("version", { ascending: false })
    .limit(30);
  const ids = [...new Set((data ?? []).map((row) => row.created_by).filter((id): id is string => Boolean(id)))];
  const { data: people } = ids.length ? await db.from("staff").select("user_id, display_name").in("user_id", ids) : { data: [] };
  const names = new Map((people ?? []).map((p) => [p.user_id, p.display_name]));
  return (data ?? []).map((row) => ({
    version: row.version,
    createdAt: row.created_at,
    note: row.note,
    by: (row.created_by && names.get(row.created_by)) || "Someone",
  }));
}

export async function restoreHome(version: number): Promise<Result<{ version: number; storeUpdated: boolean }>> {
  await requireStaff(["content_editor"]);
  if (!Number.isInteger(version) || version < 1) return { ok: false, error: "No such version." };
  const db = await staffDb();
  const { data, error } = await db.rpc("cms_restore", { p_key: HOME_KEY, p_version: version });
  if (error) return { ok: false, error: "Couldn't restore that version." };
  return { ok: true, data: { version: data, storeUpdated: await notifyStore(data) } };
}

const MAX_UPLOAD_BYTES = 15 * 1024 * 1024;
const ACCEPTED_FORMATS = new Set(["jpeg", "png", "webp", "avif", "heif", "tiff"]);

/**
 * Banner upload. The original never gets stored: it's decoded, checked, turned upright, scaled to
 * at most 2400px, and re-encoded as WebP. Re-encoding drops all metadata (camera, GPS location).
 */
export async function uploadBannerImage(form: FormData): Promise<Result<Omit<ImageRef, "alt" | "focalX" | "focalY">>> {
  await requireStaff(["content_editor"]);
  const file = form.get("file");
  if (!(file instanceof File)) return { ok: false, error: "Choose an image to upload." };
  if (file.size > MAX_UPLOAD_BYTES) return { ok: false, error: "That image is over 15 MB. Export a smaller copy." };

  const input = Buffer.from(await file.arrayBuffer());
  const limits = { limitInputPixels: 60_000_000, failOn: "error" as const };
  let meta: Metadata;
  try {
    meta = await sharp(input, limits).metadata();
  } catch {
    return { ok: false, error: "That file isn't an image we can read. Use a JPEG, PNG, WebP or HEIC photo." };
  }
  if (!meta.format || !ACCEPTED_FORMATS.has(meta.format)) return { ok: false, error: "Use a JPEG, PNG, WebP or HEIC photo." };
  if ((meta.pages ?? 1) > 1) return { ok: false, error: "Animated images aren't supported. Use a still photo." };

  const { data: output, info } = await sharp(input, limits)
    .rotate()
    .resize({ width: 2400, height: 2400, fit: "inside", withoutEnlargement: true })
    .webp({ quality: 82, effort: 5 })
    .toBuffer({ resolveWithObject: true });
  if (info.width < 800 && info.height < 800) return { ok: false, error: "That image is too small. Use one at least 800 pixels wide." };

  const key = `home/${new Date().getUTCFullYear()}/${randomUUID()}.webp`;
  const db = await staffDb();
  const { error: uploadError } = await db.storage
    .from("media")
    .upload(key, output, { contentType: "image/webp", cacheControl: "31536000", upsert: false });
  if (uploadError) return { ok: false, error: "Couldn't upload. Check your connection and try again." };

  const path = `media/${key}`;
  const { error: rowError } = await db
    .from("media_assets")
    .insert({ path, width: info.width, height: info.height, alt: "Banner image (alt text is set where it's used)" });
  if (rowError) return { ok: false, error: "Uploaded, but couldn't add it to the media library. Try again." };

  return { ok: true, data: { path, width: info.width, height: info.height } };
}
