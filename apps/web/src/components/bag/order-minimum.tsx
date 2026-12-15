import { type OrderMinimum, orderMinimumText } from "@alert/core/pricing";
import { cn } from "@/lib/cn";

/**
 * How far the bag is from the minimum order: plain words over a thin ruled line that fills in pink.
 * Only in the bag and at checkout, and only while the bag is under it.
 */
export function OrderMinimumNote({ minimum, className }: { minimum: OrderMinimum; className?: string }) {
  if (minimum.met) return null;
  const text = orderMinimumText(minimum);
  const done = Math.round(((minimum.minCents - minimum.shortCents) / minimum.minCents) * 100);
  return (
    <div role="status" className={cn("text-[14px]", className)}>
      <p className="font-semibold text-ink">{text.title}</p>
      <p className="mt-0.5 text-ink-soft">{text.detail}</p>
      <div
        role="progressbar"
        aria-label="Towards the minimum order"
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
