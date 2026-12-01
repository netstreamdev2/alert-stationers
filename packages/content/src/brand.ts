/**
 * The choices staff get in the CMS. Every option is pre-approved: tones are brand surfaces whose
 * text colours pass WCAG AA in light and dark mode (checked by test), shapes are a fixed library
 * drawn by the shared theme CSS. There is no colour picker and no free-form shape.
 */
import type { ColorToken } from "@alert/tokens";

export const toneIds = ["paper", "ink", "brand", "blush", "sand", "sage", "sky", "lilac", "butter"] as const;
export type ToneId = (typeof toneIds)[number];

export interface Tone {
  label: string;
  background: ColorToken;
  text: ColorToken;
  /** Secondary text (body copy). */
  muted: ColorToken;
  /** The serif accent phrase. */
  accent: ColorToken;
}

export const tones: Record<ToneId, Tone> = {
  paper: { label: "Paper", background: "surface", text: "ink", muted: "muted", accent: "pink" },
  ink: { label: "Ink", background: "contrast", text: "onContrast", muted: "contrastMuted", accent: "pinkBright" },
  brand: { label: "Pink", background: "brand", text: "onBrand", muted: "onBrand", accent: "onBrand" },
  blush: { label: "Blush", background: "tintBlush", text: "ink", muted: "inkSoft", accent: "pink" },
  sand: { label: "Sand", background: "tintSand", text: "ink", muted: "inkSoft", accent: "pink" },
  sage: { label: "Sage", background: "tintSage", text: "ink", muted: "inkSoft", accent: "pink" },
  sky: { label: "Sky", background: "tintSky", text: "ink", muted: "inkSoft", accent: "pink" },
  lilac: { label: "Lilac", background: "tintLilac", text: "ink", muted: "inkSoft", accent: "pink" },
  butter: { label: "Butter", background: "tintButter", text: "ink", muted: "inkSoft", accent: "pink" },
};

export const shapeIds = ["card", "crisp", "notched", "arch", "ticket"] as const;
export type ShapeId = (typeof shapeIds)[number];

export const shapes: Record<ShapeId, { label: string; hint: string }> = {
  card: { label: "Card", hint: "Soft rounded corners, like every card in the store." },
  crisp: { label: "Sticker", hint: "Crisp, nearly square corners." },
  notched: { label: "Notched", hint: "A round bite out of the top-right corner." },
  arch: { label: "Arch", hint: "A tall rounded top, like a window. Best on tall layouts." },
  ticket: { label: "Coupon", hint: "Half-circle cut-outs on both sides, for deals." },
};
