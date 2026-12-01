import type { ShapeId, ToneId } from "@alert/content";

/**
 * Tailwind classes for each CMS tone and shape. Written out in full so Tailwind can see them.
 * The colour pairs mirror @alert/content `tones`, whose contrast is checked by test.
 */
export const toneClasses: Record<
  ToneId,
  {
    surface: string;
    muted: string;
    accent: string;
    texture: string;
    label: "pink" | "on-contrast" | "on-brand";
    button: "ink" | "inverse" | "on-brand";
  }
> = {
  paper: { surface: "bg-surface text-ink ring-1 ring-inset ring-line", muted: "text-muted", accent: "text-pink", texture: "pattern-ruled", label: "pink", button: "ink" },
  ink: { surface: "bg-contrast text-on-contrast", muted: "text-contrast-muted", accent: "text-pink-bright", texture: "rule-light pattern-ruled", label: "on-contrast", button: "inverse" },
  brand: { surface: "bg-brand text-on-brand", muted: "text-on-brand", accent: "text-on-brand", texture: "rule-light pattern-dots", label: "on-brand", button: "on-brand" },
  blush: { surface: "bg-tint-blush text-ink", muted: "text-ink-soft", accent: "text-pink", texture: "pattern-dots", label: "pink", button: "ink" },
  sand: { surface: "bg-tint-sand text-ink", muted: "text-ink-soft", accent: "text-pink", texture: "pattern-ruled", label: "pink", button: "ink" },
  sage: { surface: "bg-tint-sage text-ink", muted: "text-ink-soft", accent: "text-pink", texture: "pattern-grid", label: "pink", button: "ink" },
  sky: { surface: "bg-tint-sky text-ink", muted: "text-ink-soft", accent: "text-pink", texture: "pattern-grid", label: "pink", button: "ink" },
  lilac: { surface: "bg-tint-lilac text-ink", muted: "text-ink-soft", accent: "text-pink", texture: "pattern-dots", label: "pink", button: "ink" },
  butter: { surface: "bg-tint-butter text-ink", muted: "text-ink-soft", accent: "text-pink", texture: "pattern-ruled", label: "pink", button: "ink" },
};

export const shapeClasses: Record<ShapeId, string> = {
  card: "shape-card",
  crisp: "shape-crisp",
  notched: "shape-notched",
  arch: "shape-arch",
  ticket: "shape-ticket",
};
