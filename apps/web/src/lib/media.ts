/**
 * Public URL of a CMS media file (bucket path, e.g. "media/2026/12/x.webp"). Served through
 * next/image, so shoppers' browsers only ever load images from our own origin.
 */
export function mediaUrl(path: string): string {
  const base = process.env.NEXT_PUBLIC_SUPABASE_URL;
  if (!base) throw new Error("NEXT_PUBLIC_SUPABASE_URL is not set");
  return `${base}/storage/v1/object/public/${path}`;
}

/** CSS object-position from a 0–1 focal point, so crops keep the subject in frame. */
export const focalPosition = (x: number, y: number) => `${Math.round(x * 100)}% ${Math.round(y * 100)}%`;
