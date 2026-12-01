// Renders the app icon, Android adaptive-icon layers and splash mark from the client's
// badge logo (brand/derived/logo-badge.svg). The logo is placed, never redrawn or recoloured.
//
//   node scripts/make-app-icons.mjs
//
// Output: apps/mobile/assets/brand/*.png (committed: small)
import { mkdirSync, readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("..", import.meta.url));
const webRequire = createRequire(join(root, "apps/web/package.json"));
const sharp = createRequire(webRequire.resolve("next/package.json"))("sharp");

const badge = readFileSync(join(root, "brand/derived/logo-badge.svg"));
const out = join(root, "apps/mobile/assets/brand");
mkdirSync(out, { recursive: true });

// Paper, from @alert/tokens (colors.light.paper).
const PAPER = { r: 0xfa, g: 0xf7, b: 0xf2, alpha: 1 };
const CLEAR = { r: 0, g: 0, b: 0, alpha: 0 };

/** The badge at `size` px, centred on a `canvas` px square. */
async function badgeOn(canvas, size, background) {
  const mark = await sharp(badge, { density: 600 }).resize(size, size).png().toBuffer();
  return sharp({ create: { width: canvas, height: canvas, channels: 4, background } })
    .composite([{ input: mark, gravity: "centre" }])
    .png({ compressionLevel: 9 });
}

// Store icon: full-bleed paper, badge filling most of it (iOS rounds the corners itself).
await (await badgeOn(1024, 860, PAPER)).toFile(join(out, "icon.png"));
// Android adaptive foreground: the badge inside the 66% safe zone of a 108dp canvas.
await (await badgeOn(1024, 640, CLEAR)).toFile(join(out, "adaptive-foreground.png"));
// Splash mark: drawn by the splash screen plugin at a set width, on paper.
await (await badgeOn(512, 512, CLEAR)).toFile(join(out, "splash.png"));
// Web favicon.
await (await badgeOn(96, 96, CLEAR)).toFile(join(out, "favicon.png"));

console.log(`App icons written to ${out}`);
