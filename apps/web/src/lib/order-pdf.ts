/**
 * SERVER ONLY. Order documents as PDFs: the invoice (proof of purchase until the store's
 * registered details are set) and the collection pass. Flat, like the rest of the brand: paper,
 * ink, thin rules, pink small caps; Plus Jakarta Sans embedded, so every character prints.
 */
import { readFile } from "node:fs/promises";
import path from "node:path";
import { deliveryAmountText, deliveryLines, orderDeliveryParts } from "@alert/core/delivery";
import { formatRand } from "@alert/core/money";
import { PAYMENT_OPTIONS, vatIncludedCents } from "@alert/core/orders";
import { qrPath } from "@alert/core/qr";
import {
  addressLine,
  formatCollectCode,
  formatPhone,
  holdText,
  readyText,
  weekHours,
  type Store,
} from "@alert/core/stores";
import { colors } from "@alert/tokens";
import fontkit from "@pdf-lib/fontkit";
import { PDFDocument, rgb, type PDFFont, type PDFImage, type PDFPage, type RGB } from "pdf-lib";
import type { CollectPassData } from "./collect-pass";
import type { ShopperOrder } from "./orders";

const A4: [number, number] = [595.28, 841.89];
const MARGIN = 48;
const WIDTH = A4[0] - MARGIN * 2;

function hex(value: string): RGB {
  const n = Number.parseInt(value.slice(1), 16);
  return rgb(((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255);
}

const c = colors.light;
const INK = hex(c.ink);
const SOFT = hex(c.inkSoft);
const MUTED = hex(c.muted);
const LINE = hex(c.line);
const PINK = hex(c.pink);
const PAPER = hex(c.paper);
const SAND = hex(c.tintSand);

interface Kit {
  pdf: PDFDocument;
  regular: PDFFont;
  semibold: PDFFont;
  bold: PDFFont;
  logo: PDFImage;
}

const asset = (...parts: string[]) => readFile(path.join(process.cwd(), "assets", ...parts));

async function start(title: string): Promise<Kit> {
  const pdf = await PDFDocument.create();
  pdf.registerFontkit(fontkit);
  const [regular, semibold, bold, logo] = await Promise.all([
    asset("fonts", "PlusJakartaSans_400Regular.ttf").then((b) => pdf.embedFont(b, { subset: true })),
    asset("fonts", "PlusJakartaSans_600SemiBold.ttf").then((b) => pdf.embedFont(b, { subset: true })),
    asset("fonts", "PlusJakartaSans_800ExtraBold.ttf").then((b) => pdf.embedFont(b, { subset: true })),
    asset("logo-badge-512.png").then((b) => pdf.embedPng(b)),
  ]);
  pdf.setTitle(title);
  pdf.setAuthor("Alert Stationers");
  pdf.setCreator("Alert Stationers");
  pdf.setProducer("Alert Stationers");
  return { pdf, regular, semibold, bold, logo };
}

function newPage(kit: Kit): PDFPage {
  const page = kit.pdf.addPage(A4);
  page.drawRectangle({ x: 0, y: 0, width: A4[0], height: A4[1], color: PAPER });
  return page;
}

/** Text from the top-left corner (PDF coordinates start bottom-left). */
function text(page: PDFPage, s: string, x: number, top: number, font: PDFFont, size: number, color: RGB = INK, align: "left" | "right" = "left") {
  const w = font.widthOfTextAtSize(s, size);
  page.drawText(s, { x: align === "right" ? x - w : x, y: A4[1] - top - size * 0.8, size, font, color });
}

/** Small pink capitals with wide tracking: the house label. */
function eyebrow(page: PDFPage, kit: Kit, s: string, x: number, top: number, color: RGB = PINK, align: "left" | "right" = "left") {
  const size = 7.5;
  const tracking = size * 0.16;
  const upper = s.toUpperCase();
  const width = [...upper].reduce((sum, ch) => sum + kit.bold.widthOfTextAtSize(ch, size) + tracking, -tracking);
  let cx = align === "right" ? x - width : x;
  for (const ch of upper) {
    page.drawText(ch, { x: cx, y: A4[1] - top - size * 0.8, size, font: kit.bold, color });
    cx += kit.bold.widthOfTextAtSize(ch, size) + tracking;
  }
}

function rule(page: PDFPage, top: number, x = MARGIN, width = WIDTH, color: RGB = LINE) {
  page.drawLine({ start: { x, y: A4[1] - top }, end: { x: x + width, y: A4[1] - top }, thickness: 0.75, color });
}

/** Lines of at most `width` points. */
function wrap(s: string, font: PDFFont, size: number, width: number): string[] {
  const out: string[] = [];
  for (const paragraph of s.split("\n")) {
    let line = "";
    for (const word of paragraph.split(/\s+/)) {
      const next = line ? `${line} ${word}` : word;
      if (font.widthOfTextAtSize(next, size) <= width || !line) line = next;
      else {
        out.push(line);
        line = word;
      }
    }
    out.push(line);
  }
  return out;
}

function paragraph(page: PDFPage, s: string, x: number, top: number, width: number, font: PDFFont, size: number, color: RGB = INK, leading = 1.4): number {
  const lines = wrap(s, font, size, width);
  lines.forEach((line, i) => text(page, line, x, top + i * size * leading, font, size, color));
  return top + lines.length * size * leading;
}

function qr(page: PDFPage, value: string, x: number, top: number, side: number) {
  const { size, cells } = qrPath(value);
  // Four modules of white all round: the quiet zone scanners expect.
  const quiet = 4;
  const m = side / (size + quiet * 2);
  page.drawRectangle({ x, y: A4[1] - top - side, width: side, height: side, color: rgb(1, 1, 1) });
  for (const [cx, cy] of cells) {
    page.drawRectangle({ x: x + (cx + quiet) * m, y: A4[1] - top - (cy + quiet + 1) * m, width: m + 0.02, height: m + 0.02, color: INK });
  }
}

/** "0820000000" or "+27820000000" → "082 000 0000"; anything else as it is. */
function localPhone(phone: string): string {
  const digits = phone.replace(/\D/g, "");
  const local = digits.startsWith("27") && digits.length === 11 ? `0${digits.slice(2)}` : digits;
  return /^0\d{9}$/.test(local) ? `${local.slice(0, 3)} ${local.slice(3, 6)} ${local.slice(6)}` : phone;
}

function dateSA(iso: string): string {
  return new Intl.DateTimeFormat("en-ZA", { timeZone: "Africa/Johannesburg", day: "numeric", month: "long", year: "numeric" }).format(new Date(iso));
}

function dateTimeSA(iso: string): string {
  return new Intl.DateTimeFormat("en-ZA", {
    timeZone: "Africa/Johannesburg",
    day: "numeric",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).format(new Date(iso));
}

function footer(page: PDFPage, kit: Kit, left: string, n: number, of: number) {
  rule(page, A4[1] - 40);
  text(page, left, MARGIN, A4[1] - 32, kit.regular, 7.5, MUTED);
  text(page, `Page ${n} of ${of}`, A4[0] - MARGIN, A4[1] - 32, kit.regular, 7.5, MUTED, "right");
}

/** The pass block: code, QR and store, drawn at `top`. Returns where it ends. */
function passBlock(page: PDFPage, kit: Kit, order: ShopperOrder, pass: CollectPassData, store: Store | null, top: number): number {
  const side = 112;
  page.drawRectangle({ x: MARGIN, y: A4[1] - top - side - 32, width: WIDTH, height: side + 32, color: SAND });
  qr(page, pass.qrText, MARGIN + 16, top + 16, side);
  const x = MARGIN + 16 + side + 24;
  eyebrow(page, kit, "Collection code", x, top + 20);
  text(page, formatCollectCode(pass.code), x, top + 34, kit.bold, 34, INK);
  const lines = store ? `${store.name} · ${addressLine(store)}` : "The store you chose at checkout";
  const end = paragraph(page, lines, x, top + 82, WIDTH - (x - MARGIN) - 16, kit.semibold, 9.5, SOFT);
  paragraph(page, `Show this code or the QR at the counter to collect order ${order.id}.`, x, end + 2, WIDTH - (x - MARGIN) - 16, kit.regular, 8.5, MUTED);
  return top + side + 32;
}

function header(page: PDFPage, kit: Kit, kind: string, order: ShopperOrder): number {
  page.drawImage(kit.logo, { x: MARGIN, y: A4[1] - MARGIN - 56, width: 56, height: 56 });
  eyebrow(page, kit, kind, A4[0] - MARGIN, MARGIN + 4, PINK, "right");
  text(page, order.id, A4[0] - MARGIN, MARGIN + 18, kit.bold, 22, INK, "right");
  return MARGIN + 72;
}

// ─── The invoice ─────────────────────────────────────────────────────────────────────────────

/**
 * Every paid order. A tax invoice needs the seller's registered name and VAT number, which
 * Alert Stationers hasn't confirmed yet: until INVOICE_LEGAL_NAME and INVOICE_VAT_NUMBER are set,
 * the document is titled "Proof of purchase" and says so, rather than inventing them.
 */
export async function invoicePdf(order: ShopperOrder, pass: CollectPassData | null): Promise<Uint8Array> {
  const legalName = process.env.INVOICE_LEGAL_NAME?.trim();
  const vatNumber = process.env.INVOICE_VAT_NUMBER?.trim();
  const sellerAddress = process.env.INVOICE_ADDRESS?.trim();
  const isTaxInvoice = Boolean(legalName && vatNumber);
  const kind = isTaxInvoice ? "Tax invoice" : "Proof of purchase";
  const kit = await start(`${kind} ${order.id}`);
  const pages: PDFPage[] = [];
  let page = newPage(kit);
  pages.push(page);
  let top = header(page, kit, kind, order);

  // Who sold it, to whom, and how it reaches them.
  const col = WIDTH / 3;
  eyebrow(page, kit, "From", MARGIN, top);
  let end = paragraph(
    page,
    [legalName ?? "Alert Stationers", vatNumber ? `VAT number ${vatNumber}` : null, sellerAddress ?? null].filter(Boolean).join("\n"),
    MARGIN,
    top + 14,
    col - 12,
    kit.semibold,
    9.5,
  );
  if (!isTaxInvoice) end = paragraph(page, "Registered business details and VAT number to follow.", MARGIN, end + 2, col - 12, kit.regular, 8, MUTED);
  eyebrow(page, kit, "Billed to", MARGIN + col, top);
  const billed = paragraph(
    page,
    [order.contact.name, order.contact.email, localPhone(order.contact.phone)].filter(Boolean).join("\n"),
    MARGIN + col,
    top + 14,
    col - 12,
    kit.semibold,
    9.5,
  );
  eyebrow(page, kit, order.method === "collect" ? "Collect from" : "Deliver to", MARGIN + col * 2, top);
  const where =
    order.method === "collect"
      ? order.collectStore
        ? `${order.collectStore.name}\n${addressLine(order.collectStore)}`
        : "In store"
      : order.address
        ? `${order.address.street}\n${[order.address.suburb, order.address.city].filter(Boolean).join(", ")}\n${order.address.province} ${order.address.postalCode}`
        : "";
  const deliver = paragraph(page, where, MARGIN + col * 2, top + 14, col, kit.semibold, 9.5);
  top = Math.max(end, billed, deliver) + 14;

  eyebrow(page, kit, "Date", MARGIN, top);
  text(page, order.paidAt ? dateSA(order.paidAt) : dateSA(order.placedAt), MARGIN, top + 14, kit.semibold, 9.5);
  eyebrow(page, kit, "Paid", MARGIN + col, top);
  const paidVia = (order.walletCents ?? 0) >= order.totalCents ? "from the wallet" : PAYMENT_OPTIONS[order.payment].paidVia;
  text(page, order.paidAt ? `${dateTimeSA(order.paidAt)}, ${paidVia}` : "Not paid", MARGIN + col, top + 14, kit.semibold, 9.5);
  top += 44;

  if (pass) top = passBlock(page, kit, order, pass, order.collectStore, top) + 20;

  // The lines, over as many pages as they need.
  const qtyX = MARGIN + WIDTH * 0.62;
  const unitX = MARGIN + WIDTH * 0.8;
  const totalX = A4[0] - MARGIN;
  const tableHead = (at: number) => {
    eyebrow(page, kit, "Item", MARGIN, at, MUTED);
    eyebrow(page, kit, "Qty", qtyX, at, MUTED, "right");
    eyebrow(page, kit, "Each", unitX, at, MUTED, "right");
    eyebrow(page, kit, "Amount", totalX, at, MUTED, "right");
    rule(page, at + 16, MARGIN, WIDTH, INK);
    return at + 24;
  };
  top = tableHead(top);
  for (const line of order.lines) {
    const name = line.optionLabel ? `${line.name} · ${line.optionLabel}` : line.name;
    const lines = wrap(name, kit.regular, 9.5, WIDTH * 0.55);
    const height = lines.length * 13 + 10;
    if (top + height > A4[1] - 140) {
      page = newPage(kit);
      pages.push(page);
      top = tableHead(MARGIN + 8);
    }
    lines.forEach((l, i) => text(page, l, MARGIN, top + i * 13, kit.regular, 9.5));
    text(page, String(line.qty), qtyX, top, kit.semibold, 9.5, INK, "right");
    text(page, formatRand(line.unitPriceCents), unitX, top, kit.regular, 9.5, SOFT, "right");
    text(page, formatRand(line.unitPriceCents * line.qty), totalX, top, kit.semibold, 9.5, INK, "right");
    top += height;
    rule(page, top - 5);
  }

  // Totals.
  if (top > A4[1] - 200) {
    page = newPage(kit);
    pages.push(page);
    top = MARGIN + 8;
  }
  top += 8;
  const labelX = MARGIN + WIDTH * 0.55;
  const row = (label: string, value: string, font = kit.regular, size = 9.5, color: RGB = INK) => {
    text(page, label, labelX, top, font, size, color === INK ? SOFT : color);
    text(page, value, totalX, top, font, size, color, "right");
    top += size * 1.7;
  };
  row("Subtotal", formatRand(order.subtotalCents));
  if (order.method === "collect") row("Collection", "Free");
  else {
    const parts = orderDeliveryParts({
      deliveryCents: order.deliveryCents,
      heavyCents: order.deliveryHeavyCents ?? 0,
      remoteCents: order.deliveryRemoteCents ?? 0,
    });
    for (const line of deliveryLines(parts)) row(line.label, deliveryAmountText(line.cents));
  }
  const wallet = order.walletCents ?? 0;
  rule(page, top - 2, labelX, totalX - labelX, INK);
  top += 6;
  text(page, "Total", labelX, top + 4, kit.bold, 12, INK);
  text(page, formatRand(order.totalCents), totalX, top, kit.bold, 20, INK, "right");
  top += 28;
  text(page, `Includes VAT at 15% of ${formatRand(vatIncludedCents(order.totalCents))}`, totalX, top, kit.regular, 8.5, MUTED, "right");
  top += 22;
  // How it was paid, when more than one way.
  if (wallet > 0 && wallet < order.totalCents) {
    eyebrow(page, kit, "Paid", labelX, top, MUTED);
    top += 14;
    row("From your wallet", formatRand(wallet), kit.semibold, 9.5, hex(c.success));
    row(`Paid ${PAYMENT_OPTIONS[order.payment].paidVia}`, formatRand(order.totalCents - wallet));
  }
  if (order.shortfalls.length > 0) {
    paragraph(
      page,
      "Some items couldn’t be packed. Refunds, credits and replacements for them are shown on the order in your account.",
      MARGIN,
      top + 12,
      WIDTH * 0.5,
      kit.regular,
      8.5,
      MUTED,
    );
  }

  pages.forEach((p, i) => footer(p, kit, `Alert Stationers · ${kind} ${order.id} · Prices include VAT`, i + 1, pages.length));
  return kit.pdf.save();
}

// ─── The collection pass ─────────────────────────────────────────────────────────────────────

/** One page to print or keep on the phone: the code, a large QR, the store and when to come. */
export async function collectPassPdf(order: ShopperOrder, pass: CollectPassData): Promise<Uint8Array> {
  const kit = await start(`Collection pass ${order.id}`);
  const page = newPage(kit);
  const store = order.collectStore;
  let top = header(page, kit, "Collection pass", order);

  eyebrow(page, kit, "Collect from", MARGIN, top);
  text(page, store?.name ?? "Your store", MARGIN, top + 14, kit.bold, 26);
  top = paragraph(page, store ? addressLine(store) : "The store you chose at checkout", MARGIN, top + 50, WIDTH, kit.regular, 11, SOFT) + 18;

  // The code and the QR, side by side on a sand panel.
  const side = 200;
  page.drawRectangle({ x: MARGIN, y: A4[1] - top - side - 48, width: WIDTH, height: side + 48, color: SAND });
  qr(page, pass.qrText, MARGIN + 24, top + 24, side);
  const x = MARGIN + 24 + side + 28;
  eyebrow(page, kit, "Your code", x, top + 40);
  text(page, formatCollectCode(pass.code), x, top + 56, kit.bold, 40);
  const items = order.lines.reduce((n, l) => n + l.qty, 0);
  let right = top + 112;
  eyebrow(page, kit, "Order", x, right, MUTED);
  text(page, `${order.id} · ${items} ${items === 1 ? "item" : "items"}`, x, right + 13, kit.semibold, 11);
  right += 40;
  eyebrow(page, kit, "For", x, right, MUTED);
  text(page, order.contact.name, x, right + 13, kit.semibold, 11);
  top += side + 48 + 24;

  top = paragraph(
    page,
    "Show this code or the QR at the counter. Keep it to yourself: anyone with it can collect the order.",
    MARGIN,
    top,
    WIDTH,
    kit.semibold,
    10,
    INK,
  );
  top += 18;

  if (store) {
    const col = WIDTH / 2;
    eyebrow(page, kit, "Collecting", MARGIN, top);
    let left = top + 16;
    left = paragraph(page, readyText(store.readyHours), MARGIN, left, col - 16, kit.semibold, 10) + 2;
    left = paragraph(page, "We’ll tell you as soon as it’s ready to collect.", MARGIN, left, col - 16, kit.regular, 9, MUTED) + 8;
    left = paragraph(page, holdText(store.holdDays), MARGIN, left, col - 16, kit.semibold, 10) + 8;
    if (store.collectNote) {
      left = paragraph(page, "When you get there", MARGIN, left, col - 16, kit.semibold, 10) + 2;
      left = paragraph(page, store.collectNote, MARGIN, left, col - 16, kit.regular, 9, MUTED) + 8;
    }
    left = paragraph(page, `Questions? Call ${formatPhone(store.phone)}`, MARGIN, left, col - 16, kit.regular, 9, SOFT);

    eyebrow(page, kit, "Collection hours", MARGIN + col, top);
    let at = top + 18;
    for (const d of weekHours(store.collectHours)) {
      text(page, d.day, MARGIN + col, at, kit.regular, 9.5, SOFT);
      text(page, d.text, A4[0] - MARGIN, at, kit.semibold, 9.5, d.text === "Closed" ? MUTED : INK, "right");
      rule(page, at + 15, MARGIN + col, col);
      at += 20;
    }
    top = Math.max(left, at);
  }

  footer(page, kit, `Alert Stationers · Collection pass ${order.id}`, 1, 1);
  return kit.pdf.save();
}

/** An address block for the waybill. */
export interface WaybillAddress {
  name: string;
  phone: string | null;
  street: string;
  suburb: string;
  city: string;
  province: string;
  postalCode: string;
}

/**
 * The pretend courier's waybill: one page per parcel, marked TEST in large type so it can never be
 * mistaken for a real booking. A real courier supplies its own.
 */
export async function testWaybillPdf(w: {
  reference: string;
  trackingRef: string;
  from: WaybillAddress;
  to: WaybillAddress;
  parcels: { lengthCm: number; widthCm: number; heightCm: number; weightKg: number; description: string; itemCount: number }[];
}): Promise<Uint8Array> {
  const kit = await start(`Test waybill ${w.trackingRef}`);
  const half = (WIDTH - 24) / 2;
  const address = (page: PDFPage, label: string, a: WaybillAddress, x: number, top: number) => {
    eyebrow(page, kit, label, x, top);
    text(page, a.name, x, top + 16, kit.semibold, 13);
    let y = top + 36;
    for (const line of [a.street, a.suburb, `${a.city} ${a.postalCode}`, a.province, a.phone ? localPhone(a.phone) : ""]) {
      if (!line.trim()) continue;
      text(page, line, x, y, kit.regular, 10.5, SOFT);
      y += 15;
    }
  };
  w.parcels.forEach((parcel, i) => {
    const page = newPage(kit);
    text(page, "TEST WAYBILL", MARGIN, MARGIN, kit.bold, 34, PINK);
    paragraph(page, "Made by the store's pretend courier for testing. Not a courier booking: nobody will collect this parcel.", MARGIN, MARGIN + 44, WIDTH, kit.regular, 10, SOFT);
    rule(page, MARGIN + 80);
    eyebrow(page, kit, "Tracking number", MARGIN, MARGIN + 100);
    text(page, w.trackingRef, MARGIN, MARGIN + 116, kit.bold, 26);
    eyebrow(page, kit, "Order", MARGIN, MARGIN + 160);
    text(page, w.reference, MARGIN, MARGIN + 176, kit.semibold, 14);
    qr(page, w.trackingRef, MARGIN + WIDTH - 120, MARGIN + 96, 120);
    rule(page, MARGIN + 230);
    address(page, "From", w.from, MARGIN, MARGIN + 250);
    address(page, "To", w.to, MARGIN + half + 24, MARGIN + 250);
    rule(page, MARGIN + 380);
    eyebrow(page, kit, `Parcel ${i + 1} of ${w.parcels.length}`, MARGIN, MARGIN + 400);
    text(page, parcel.description, MARGIN, MARGIN + 416, kit.semibold, 13);
    text(page, `${parcel.lengthCm} × ${parcel.widthCm} × ${parcel.heightCm} cm · ${parcel.weightKg} kg · ${parcel.itemCount} ${parcel.itemCount === 1 ? "item" : "items"}`, MARGIN, MARGIN + 436, kit.regular, 10.5, SOFT);
    footer(page, kit, `Test waybill ${w.trackingRef}`, i + 1, w.parcels.length);
  });
  return kit.pdf.save();
}
