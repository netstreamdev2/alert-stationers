import { freeDeliveryText, type DeliveryCharge } from "@alert/core/delivery";
import { formatRand } from "@alert/core/money";
import { cn } from "@/lib/cn";

/**
 * How far the bag is from free delivery, like the minimum-order note: plain words over a thin
 * ruled line that fills in pink. Quiet once delivery is free, or when it never is.
 */
export function FreeDeliveryNote({
  shortCents,
  freeFromCents,
  charge,
  className,
}: {
  shortCents: number | null;
  freeFromCents: number | null;
  /** The bag's delivery as it stands: with a surcharge, reaching the total doesn't make it free. */
  charge: Pick<DeliveryCharge, "standardCents" | "heavyCents" | "remoteCents">;
  className?: string;
}) {
  const text = freeDeliveryText(shortCents, freeFromCents, charge);
  if (!text || shortCents === null || !freeFromCents) return null;
  const done = Math.min(100, Math.max(0, Math.round(((freeFromCents - shortCents) / freeFromCents) * 100)));
  return (
    <div role="status" className={cn("text-[14px]", className)}>
      <p className="font-semibold text-ink">{text.title}</p>
      <p className="mt-0.5 text-ink-soft">{text.detail}</p>
      <div
        role="progressbar"
        aria-label={`Goods total towards ${formatRand(freeFromCents)}`}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={done}
        className="mt-3 h-[3px] w-full bg-ink/10"
      >
        <div className="h-full bg-brand" style={{ width: `${done}%` }} />
      </div>
    </div>
  );
}
