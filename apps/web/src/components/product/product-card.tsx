import { percentOff, stockState, totalStock, type PublicProduct } from "@alert/core";
import Link from "next/link";
import { AddToBagButton } from "@/components/bag/add-to-bag-button";
import { ClockIcon } from "@/components/icons";
import { Tag } from "@/components/ui";
import { cn } from "@/lib/cn";
import { Countdown } from "./countdown";
import { Price } from "./price";
import { ProductArt } from "./product-art";
import { categoryTile } from "./tile";

const CARD_SIZES = "(min-width: 1024px) 300px, 50vw";

function Swatches({ product }: { product: PublicProduct }) {
  if (product.options?.kind !== "colour") return null;
  const values = product.options.values;
  return (
    <ul className="mt-2.5 flex items-center gap-1.5" aria-label={`${values.length} colours`}>
      {values.map((option) => (
        <li key={option.key}>
          <span
            aria-hidden="true"
            className={cn("block size-3.5 rounded-full ring-1 ring-inset ring-ink/15", option.stock === 0 && "swatch-out")}
            style={{ backgroundColor: option.swatch }}
          />
          <span className="sr-only">
            {option.label}
            {option.stock === 0 ? " (sold out)" : ""}
          </span>
        </li>
      ))}
    </ul>
  );
}

/**
 * The tile's action, a frosted bar along the bottom of the picture: "Add to bag" for simple
 * products, "Choose colour" / "Choose size" (to the product page) for ones with options. Always
 * shown on touch screens; on desktop it rises in on hover or keyboard focus.
 */
function TileAction({ product }: { product: PublicProduct }) {
  if (stockState(product) === "out") return null;
  if (product.options) {
    const what = product.options.kind === "colour" ? "colour" : "size";
    return (
      <Link
        href={`/product/${product.slug}`}
        aria-label={`Choose a ${what} for ${product.name}`}
        className="glass-strong flex h-11 w-full items-center justify-center rounded-full text-[14px] font-semibold text-ink transition-colors duration-200 hover:bg-ink hover:text-paper"
      >
        Choose {what}
      </Link>
    );
  }
  return <AddToBagButton variant="quick" slug={product.slug} name={product.name} />;
}

export function ProductCard({ product }: { product: PublicProduct }) {
  const state = stockState(product);
  const units = totalStock(product);
  const discount = product.special ? percentOff(product.priceCents, product.special.priceCents) : 0;

  return (
    <article className="group relative" data-fly-scope>
      <div className="relative">
        <Link href={`/product/${product.slug}`} className="block rounded-tile" tabIndex={-1} aria-hidden="true">
          <div
            data-fly-source
            className={cn("@container relative aspect-[4/5] overflow-hidden rounded-tile", categoryTile[product.category].tint)}
          >
            <ProductArt product={product} sizes={CARD_SIZES} />
          </div>
        </Link>

        <div className="pointer-events-none absolute left-3 top-3 flex flex-col items-start gap-1.5">
          {discount > 0 ? <Tag tone="ink">−{discount}%</Tag> : null}
          {state === "low" ? <Tag tone="brand">{units === 1 ? "Last one" : `Only ${units} left`}</Tag> : null}
          {state === "out" ? <Tag tone="muted">Sold out</Tag> : null}
          {product.special?.endsAt ? (
            <Tag tone="glass">
              <ClockIcon className="size-3.5" strokeWidth={2.25} />
              <Countdown endsAt={product.special.endsAt} />
            </Tag>
          ) : null}
        </div>

        {/* Outside the link (no nested controls). */}
        <div className="absolute inset-x-3 bottom-3 transition-[opacity,translate] duration-300 ease-glide lg:translate-y-2 lg:opacity-0 lg:group-hover:translate-y-0 lg:group-hover:opacity-100 lg:group-focus-within:translate-y-0 lg:group-focus-within:opacity-100 motion-reduce:transition-none">
          <TileAction product={product} />
        </div>
      </div>

      <Link href={`/product/${product.slug}`} className="block px-1 pt-3">
        <h3 className="line-clamp-2 text-[15px] font-semibold leading-snug text-ink group-hover:text-pink">{product.name}</h3>
        <p className="mt-0.5 text-[13px] text-muted">{product.brand}</p>
        <Price product={product} className="mt-1.5" />
        <Swatches product={product} />
      </Link>
    </article>
  );
}
