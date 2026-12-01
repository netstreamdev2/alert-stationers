import { getProduct, getSchoolList } from "@alert/core";
import { colors, type Palette } from "@alert/tokens";
import { describe, expect, it } from "vitest";
import { defaultHome, homeDocumentSchema, internalHref, line, parseOr, tones, type HomeDocument } from "../src/index";

describe("the default home page", () => {
  it("parses", () => {
    expect(homeDocumentSchema.parse(defaultHome)).toEqual(defaultHome);
  });

  it("only names products and school lists that exist", () => {
    for (const section of defaultHome.sections) {
      if (section.type === "products") section.products.forEach((slug) => expect(() => getProduct(slug)).not.toThrow());
      if (section.type === "hero") {
        expect(getProduct(section.deal.product).special?.endsAt).toBeTruthy();
        expect(() => getSchoolList(section.schoolList)).not.toThrow();
      }
      if (section.type === "appPromo") expect(() => getSchoolList(section.schoolList)).not.toThrow();
    }
  });
});

describe("links stay inside the store", () => {
  it.each(["/shop", "/product/gel-pens-6", "/shop?sort=price#top", "/specials"])("accepts %s", (href) => {
    expect(internalHref.safeParse(href).success).toBe(true);
  });
  it.each([
    "https://evil.example",
    "//evil.example",
    "/\\evil.example",
    "javascript:alert(1)",
    "shop",
    "/shop\"><script>",
    " https://x.y",
  ])("rejects %s", (href) => {
    expect(internalHref.safeParse(href).success).toBe(false);
  });
});

describe("text fields are plain text", () => {
  it("rejects markup and line breaks", () => {
    expect(line(60).safeParse("<img src=x onerror=alert(1)>").success).toBe(false);
    expect(line(60).safeParse("two\nlines").success).toBe(false);
  });
  it("enforces the length limit after trimming", () => {
    expect(line(5).safeParse("  12345  ").success).toBe(true);
    expect(line(5).safeParse("123456").success).toBe(false);
  });
});

describe("page structure", () => {
  const hero = defaultHome.sections[0]!;
  const rest = defaultHome.sections.slice(1);

  it("keeps the hero first", () => {
    const moved: HomeDocument = { sections: [...rest, hero] };
    expect(homeDocumentSchema.safeParse(moved).success).toBe(false);
  });

  it("rejects duplicate section ids", () => {
    const dup: HomeDocument = { sections: [...defaultHome.sections, { ...rest[0]!, id: hero.id }] };
    expect(homeDocumentSchema.safeParse(dup).success).toBe(false);
  });

  it("needs an image unless a banner is text only", () => {
    const banner = {
      id: "promo",
      type: "banner",
      tone: "sky",
      shape: "notched",
      layout: "image-right",
      heading: { text: "Hello" },
    };
    expect(homeDocumentSchema.safeParse({ sections: [banner] }).success).toBe(false);
    expect(homeDocumentSchema.safeParse({ sections: [{ ...banner, layout: "text-only" }] }).success).toBe(true);
  });

  it("falls back to the default when a published body is broken", () => {
    expect(parseOr(homeDocumentSchema, { sections: "nope" }, defaultHome)).toBe(defaultHome);
    expect(parseOr(homeDocumentSchema, null, defaultHome)).toBe(defaultHome);
  });
});

// WCAG 2.2 relative luminance and contrast ratio.
function luminance(hex: string): number {
  const [r, g, b] = [1, 3, 5].map((i) => {
    const c = parseInt(hex.slice(i, i + 2), 16) / 255;
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  }) as [number, number, number];
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}
function contrast(a: string, b: string): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x) as [number, number];
  return (hi + 0.05) / (lo + 0.05);
}

describe("every tone staff can pick is readable (WCAG AA)", () => {
  for (const [scheme, palette] of Object.entries(colors) as [string, Palette][]) {
    for (const [id, tone] of Object.entries(tones)) {
      it(`${id} in ${scheme} mode`, () => {
        const bg = palette[tone.background];
        expect(contrast(palette[tone.text], bg), "body text").toBeGreaterThanOrEqual(4.5);
        expect(contrast(palette[tone.muted], bg), "secondary text").toBeGreaterThanOrEqual(4.5);
        // The accent is always large display text: AA large-text threshold.
        expect(contrast(palette[tone.accent], bg), "accent").toBeGreaterThanOrEqual(3);
      });
    }
  }
});
