// Server or client: light entry points only.
import { deliveryAmountText, deliveryLineHint, deliveryLines, type DeliveryCharge } from "@alert/core/delivery";
import { cn } from "@/lib/cn";

/**
 * An order summary's delivery rows, inside its <dl>: the fee ("Free" when waived), then each
 * surcharge with a line saying why. The same words as the app and the invoice.
 */
export function DeliveryRows({
  charge,
  className,
}: {
  charge: Pick<DeliveryCharge, "standardCents" | "heavyCents" | "remoteCents" | "heavyOverKg">;
  className?: string;
}) {
  return deliveryLines(charge).map((line) => {
    const hint = deliveryLineHint(line, charge.heavyOverKg);
    return (
      <div key={line.key} className={cn("flex justify-between gap-4", className)}>
        <dt className="text-ink-soft">
          {line.label}
          {hint ? <span className="mt-0.5 block text-[12px] leading-snug text-muted">{hint}</span> : null}
        </dt>
        <dd className="shrink-0 tabular-nums">{deliveryAmountText(line.cents)}</dd>
      </div>
    );
  });
}
