import { cn } from "@/lib/cn";

/** A product photo, served by the store (images live on its origin). */
export function ProductThumb({ path, className }: { path: string | null; className?: string }) {
  const origin = process.env.WEB_ORIGIN ?? "http://localhost:3000";
  return (
    <span className={cn("block size-12 shrink-0 overflow-hidden rounded-lg bg-tint-sand", className)}>
      {path ? (
        // eslint-disable-next-line @next/next/no-img-element -- the store serves its own optimised WebP; next/image would re-optimise it here
        <img src={`${origin}${path}`} alt="" loading="lazy" className="size-full object-cover" />
      ) : null}
    </span>
  );
}
