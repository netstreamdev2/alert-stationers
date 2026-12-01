import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { colors, type ColorToken } from "../src/index";

const css = readFileSync(fileURLToPath(new URL("../theme.css", import.meta.url)), "utf8");

/** Reads `--name: #hex;` declarations from one CSS block. */
function hexVars(block: string): Map<string, string> {
  const vars = new Map<string, string>();
  for (const match of block.matchAll(/--([a-z0-9-]+):\s*(#[0-9a-f]{6})\s*;/gi)) {
    vars.set(match[1] as string, (match[2] as string).toLowerCase());
  }
  return vars;
}

const kebab = (token: string) => token.replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`);

const rootBlock = css.slice(css.indexOf(":root {"), css.indexOf("@media (prefers-color-scheme: dark)"));
const darkBlock = css.slice(css.indexOf("@media (prefers-color-scheme: dark)"), css.indexOf("@theme"));
const webLight = hexVars(rootBlock);
const webDark = new Map([...webLight, ...hexVars(darkBlock)]);

describe("design tokens match the shared theme CSS", () => {
  it("finds the web colour blocks", () => {
    expect(webLight.size).toBeGreaterThan(20);
    expect(hexVars(darkBlock).size).toBeGreaterThan(10);
  });

  for (const [scheme, web] of [
    ["light", webLight],
    ["dark", webDark],
  ] as const) {
    it(`${scheme}: every token has the same value as the web`, () => {
      const mismatches = (Object.keys(colors[scheme]) as ColorToken[])
        .map((token) => ({ token, app: colors[scheme][token].toLowerCase(), web: web.get(kebab(token)) }))
        .filter(({ app, web }) => app !== web);
      expect(mismatches).toEqual([]);
    });
  }
});
