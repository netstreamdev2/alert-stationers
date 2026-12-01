import { HOME_KEY, defaultHome, homeDocumentSchema, type HomeDocument } from "@alert/content";
import { cacheLife, cacheTag } from "next/cache";
import { publicDb } from "./supabase";

export const contentTag = (key: string) => `content:${key}`;

export interface LoadedContent<T> {
  doc: T;
  /** The published version shown, or 0 for the built-in default. */
  version: number;
}

/**
 * The published home page. Cached until the admin's publish webhook drops it, with an hourly
 * background refresh as a backstop. If the database can't be reached, the built-in default is
 * cached for a minute only, so an outage never pins it in place.
 */
export async function getHome(): Promise<LoadedContent<HomeDocument>> {
  "use cache";
  cacheTag(contentTag(HOME_KEY));

  const { data, error } = await publicDb().rpc("content_published", { p_key: HOME_KEY });
  if (error) {
    cacheLife("seconds");
    console.error("Home content unavailable, showing the default:", error.message);
    return { doc: defaultHome, version: 0 };
  }
  cacheLife("hours");
  const row = data[0];
  if (!row) return { doc: defaultHome, version: 0 };
  const parsed = homeDocumentSchema.safeParse(row.body);
  if (!parsed.success) {
    console.error(`Published ${HOME_KEY} v${row.version} doesn't parse; showing the default.`);
    return { doc: defaultHome, version: 0 };
  }
  return { doc: parsed.data, version: row.version };
}
