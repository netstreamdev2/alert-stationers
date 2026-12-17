import { DELIVERY_OPTIONS, PAYMENT_OPTIONS, formatRand, vatIncludedCents, type Catalogue, type Order } from "@alert/core";
import { orderDeliveryParts } from "@alert/core/delivery";
import { addressLine, type Store } from "@alert/core/stores";
import { lineOutcome, orderMoney, type LineOutcome, type Shortfall } from "@alert/core/orders";
import Image from "next/image";
import Link from "next/link";
import { getCatalogue } from "@/lib/catalogue";
import { DeliveryRows } from "@/components/delivery/delivery-rows";
import { categoryTile } from "@/components/product/tile";
import { Tag } from "@/components/ui";
import { cn } from "@/lib/cn";

/** "11 Nov 2026, 14:05" in SA time. */
export function dateTimeSA(iso: string): string {
  const d = new Date(Date.parse(iso) + 2 * 60 * 60 * 1000);
  const months = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  return `${d.getUTCDate()} ${months[d.getUTCMonth()]} ${d.getUTCFullYear()}, ${String(d.getUTCHours()).padStart(2, "0")}:${String(d.getUTCMinutes()).padStart(2, "0")}`;
}

/** The picture for an order line (its option's own photo when it has options). */
export function lineImage(line: Order["lines"][number], catalogue: Catalogue): { src?: string | undefined; tint: string } {
  const product = catalogue.findProduct(line.slug);
  const option = line.option ? product?.options?.values.find((o) => o.key === line.option) : undefined;
  return { src: line.option ? option?.image : product?.image, tint: product ? categoryTile[product.category].tint : "bg-tint-sand" };
}

const FATE_TAG: Record<Exclude<LineOutcome["fate"], "ok">, { text: string; tone: "ink" | "brand" | "muted" }> = {
  choose: { text: "Your choice needed", tone: "brand" },
  waiting: { text: "Waiting for stock", tone: "muted" },
  back: { text: "Back in stock", tone: "muted" },
  refunded: { text: "Refunded", tone: "ink" },
  swapped: { text: "Swapped", tone: "ink" },
};

/** What happened to the missing units, in a line. */
function fateText(o: LineOutcome): string {
  switch (o.fate) {
    case "choose":
      return `${o.missingQty} not found. Choose above what you'd like instead.`;
    case "waiting":
      return `${o.missingQty} not found yet. Your box waits until it's back.`;
    case "back":
      return "It came back in stock and goes in your box.";
    case "refunded":
      return `${o.missingQty} not found: ${formatRand(o.refundCents)} back to how you paid.`;
    case "swapped":
      return `${o.missingQty} not found, so we're sending the item below instead.`;
    default:
      return "";
  }
}

/**
 * The order's lines, and what became of each: units that weren't on the shelf are scratched out,
 * with what happened instead (a swap, a refund, waiting for stock, or the customer's choice still open).
 */
export async function OrderLines({ order, shortfalls = [] }: { order: Order; shortfalls?: Shortfall[] }) {
  const catalogue = await getCatalogue();
  return (
    <ul className="divide-y divide-ink/10">
      {order.lines.map((line) => {
        const { src, tint } = lineImage(line, catalogue);
        const o = lineOutcome(line, shortfalls);
        const short = o.missingQty > 0;
        return (
          <li key={`${line.slug}-${line.option ?? ""}`} className="py-3">
            <div className="flex items-center gap-4">
              <Link
                href={`/product/${line.slug}`}
                className={cn("relative size-16 shrink-0 overflow-hidden rounded-xl", tint, o.packedQty === 0 && "opacity-50")}
              >
                {src ? <Image src={src} alt="" fill sizes="64px" className="product-shot object-contain p-1.5" /> : null}
              </Link>
              <div className="min-w-0 flex-1">
                <p
                  className={cn(
                    "truncate text-[14px] font-semibold",
                    o.packedQty === 0 && "text-muted line-through decoration-error/70 decoration-2",
                  )}
                >
                  {line.name}
                </p>
                <p className="text-[13px] text-muted">
                  {line.optionLabel ? `${line.optionLabel} · ` : ""}
                  {short ? (
                    <>
                      {o.packedQty > 0 ? `${o.packedQty} packed · ` : ""}
                      <s className="decoration-error/70 decoration-2">
                        {o.missingQty} × {formatRand(line.unitPriceCents)}
                      </s>
                    </>
                  ) : (
                    <>
                      {line.qty} × {formatRand(line.unitPriceCents)}
                    </>
                  )}
                </p>
                {o.fate !== "ok" ? (
                  <p className="mt-1 flex flex-wrap items-center gap-2 text-[13px] text-ink-soft">
                    <Tag tone={FATE_TAG[o.fate].tone}>{FATE_TAG[o.fate].text}</Tag>
                    <span>{fateText(o)}</span>
                  </p>
                ) : null}
              </div>
              <div className="text-right">
                <p className="text-[14px] font-semibold tabular-nums">{formatRand(line.qty * line.unitPriceCents)}</p>
                {short ? (
                  <p className="text-[12px] tabular-nums text-muted">{formatRand(o.packedQty * line.unitPriceCents)} packed</p>
                ) : null}
              </div>
            </div>
            {o.alternative ? (
              <div className="ml-20 mt-3 flex items-center gap-4 border-l-2 border-pink/60 pl-4">
                <span className="relative size-12 shrink-0 overflow-hidden rounded-lg bg-tint-sand">
                  {o.alternative.image?.startsWith("/") ? (
                    <Image src={o.alternative.image} alt="" fill sizes="48px" className="product-shot object-contain p-1" />
                  ) : null}
                </span>
                <div className="min-w-0 flex-1">
                  <p className="text-[11px] font-extrabold uppercase tracking-[0.1em] text-pink">Instead</p>
                  <p className="truncate text-[14px] font-semibold">{o.alternative.name}</p>
                  <p className="text-[13px] text-muted">
                    {o.alternative.qty} × {formatRand(o.alternative.unitCents)}
                    {o.creditCents > 0 ? ` · ${formatRand(o.creditCents)} difference to your wallet` : ""}
                  </p>
                </div>
                <p className="text-[14px] font-semibold tabular-nums">{formatRand(o.alternative.qty * o.alternative.unitCents)}</p>
              </div>
            ) : null}
          </li>
        );
      })}
    </ul>
  );
}

/** What was paid, and what came back: refunds to how they paid, and the difference on swaps to the wallet. */
export function OrderTotals({ order, shortfalls = [] }: { order: Order; shortfalls?: Shortfall[] }) {
  const money = orderMoney(order.totalCents, shortfalls, order.walletCents);
  const changed = money.refundCents > 0 || money.creditCents > 0;
  return (
    <dl className="space-y-2 text-[14px]">
      <div className="flex justify-between">
        <dt className="text-ink-soft">Subtotal</dt>
        <dd className="tabular-nums">{formatRand(order.subtotalCents)}</dd>
      </div>
      {order.method === "courier" ? (
        <DeliveryRows
          charge={{
            ...orderDeliveryParts({
              deliveryCents: order.deliveryCents,
              heavyCents: order.deliveryHeavyCents ?? 0,
              remoteCents: order.deliveryRemoteCents ?? 0,
            }),
            heavyOverKg: null,
          }}
        />
      ) : (
        <div className="flex justify-between">
          <dt className="text-ink-soft">Collection</dt>
          <dd>Free</dd>
        </div>
      )}
      <div className="mt-4 flex justify-between border-t border-ink/10 pt-3 text-[16px] font-bold">
        <dt>{changed ? "You paid" : "Total"}</dt>
        <dd className="tabular-nums">{formatRand(order.totalCents)}</dd>
      </div>
      {money.walletCents > 0 ? (
        <div className="flex justify-between text-ink-soft">
          <dt>{money.walletCents === order.totalCents ? "All from your wallet" : "Of which from your wallet"}</dt>
          <dd className="tabular-nums">{formatRand(money.walletCents)}</dd>
        </div>
      ) : null}
      {money.refundCents > 0 ? (
        <div className="flex justify-between">
          <dt className="text-ink-soft">Refund, back to how you paid</dt>
          <dd className="tabular-nums">−{formatRand(money.refundCents)}</dd>
        </div>
      ) : null}
      {money.creditCents > 0 ? (
        <div className="flex justify-between">
          <dt className="text-ink-soft">
            To your{" "}
            <Link href="/account/credits" className="underline decoration-ink/30 underline-offset-2 hover:text-ink">
              wallet
            </Link>
          </dt>
          <dd className="tabular-nums">−{formatRand(money.creditCents)}</dd>
        </div>
      ) : null}
      {changed ? (
        <div className="flex justify-between border-t border-ink/10 pt-3 text-[16px] font-bold">
          <dt>Your order now costs</dt>
          <dd className="tabular-nums">{formatRand(money.netCents)}</dd>
        </div>
      ) : null}
      {money.pending ? (
        <p className="text-[13px] text-pink">Some items are still being decided, so this can still change.</p>
      ) : (
        <p className="text-right text-[12px] text-muted">Includes VAT of {formatRand(vatIncludedCents(order.totalCents))}</p>
      )}
    </dl>
  );
}

export function OrderFacts({ order, store }: { order: Order; store?: Store | null }) {
  return (
    <dl className="grid grid-cols-1 gap-6 text-[14px] sm:grid-cols-2">
      <div>
        <dt className="text-[11px] font-extrabold uppercase tracking-[0.16em] text-pink">
          {order.method === "courier" ? "Delivering to" : "Collecting"}
        </dt>
        <dd className="mt-2 font-medium leading-relaxed">
          {order.contact.name}
          <br />
          {order.address ? (
            <>
              {order.address.street}, {order.address.suburb}
              <br />
              {order.address.city}, {order.address.province}, {order.address.postalCode}
            </>
          ) : store ? (
            <>
              {store.name}
              <br />
              {addressLine(store)}
            </>
          ) : (
            "From the store chosen at checkout"
          )}
        </dd>
      </div>
      <div>
        <dt className="text-[11px] font-extrabold uppercase tracking-[0.16em] text-pink">Details</dt>
        <dd className="mt-2 font-medium leading-relaxed">
          {DELIVERY_OPTIONS[order.method].label}
          <br />
          Paid {PAYMENT_OPTIONS[order.payment].paidVia}
          <br />
          Placed {dateTimeSA(order.placedAt)} on the {order.channel === "app" ? "app" : "website"}
        </dd>
      </div>
    </dl>
  );
}
