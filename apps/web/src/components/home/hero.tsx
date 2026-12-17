import { formatRand, percentOff, type Catalogue } from "@alert/core";
import type { HeroSection } from "@alert/content";
import Link from "next/link";
import { Fragment } from "react";
import { ArrowRightIcon, ClockIcon, PulseIcon } from "@/components/icons";
import { Countdown } from "@/components/product/countdown";
import { PencilMascot } from "@/components/site/mascot";
import { Ambient, ButtonLink, Tag } from "@/components/ui";
import { getCatalogue } from "@/lib/catalogue";
import { cn } from "@/lib/cn";
import { cssVar } from "@/lib/style";
import { ListPreview } from "./list-preview";

/** The deal's product, only while it's on a timed special. */
function dealProduct(slug: string, catalogue: Catalogue) {
  const product = catalogue.findProduct(slug);
  return product?.special?.endsAt ? product : undefined;
}

/** The timed deal, one line in the strip under the hero. Nothing if the product is gone or off special. */
function Deal({ label, product: slug, catalogue, at }: HeroSection["deal"] & { catalogue: Catalogue; at: number }) {
  const product = dealProduct(slug, catalogue);
  const special = product?.special;
  if (!product || !special?.endsAt) return null;
  const discount = percentOff(product.priceCents, special.priceCents);

  return (
    <Link href={`/product/${product.slug}`} className="group flex items-center gap-4 py-5 sm:pr-8">
      {/* The sticker is slapped on as the strip arrives, then wiggles now and then. */}
      <span className="stamp inline-flex shrink-0" style={cssVar("--delay", `${at + 250}ms`)}>
        <Tag tone="brand" className="h-9 px-3 text-[14px]">
          −{discount}%
        </Tag>
      </span>
      <span className="min-w-0 flex-1">
        <span className="block truncate text-[15px] font-semibold underline-offset-4 group-hover:underline">
          {label}: {product.name}
        </span>
        <span className="flex flex-wrap items-center gap-x-3 text-[13px] text-ink-soft">
          <span>
            <span className="font-semibold text-pink tabular-nums">{formatRand(special.priceCents)}</span>
            <span className="sr-only">, was</span> <s className="tabular-nums text-muted">{formatRand(product.priceCents)}</s>
          </span>
          <span className="inline-flex items-center gap-1.5">
            <ClockIcon className="size-3.5" strokeWidth={2.25} />
            <Countdown endsAt={special.endsAt} seconds />
          </span>
        </span>
      </span>
      <ArrowRightIcon className="nudge size-5 shrink-0 text-ink" />
    </Link>
  );
}

export async function Hero({ section }: { section: HeroSection }) {
  const catalogue = await getCatalogue();
  const list = catalogue.findSchoolList(section.schoolList);
  // A list or deal product that's been removed collapses its space instead of leaving a hole.
  const hasDeal = dealProduct(section.deal.product, catalogue) !== undefined;
  const titleId = `${section.id}-title`;
  // Each line rises a beat after the one before it.
  const delay = (index: number) => cssVar("--delay", `${80 * (index + 1)}ms`);
  const after = 80 * (section.lines.length + (section.accent ? 1 : 0));

  return (
    <section aria-labelledby={titleId} className="relative isolate">
      <Ambient className="h-[52rem]" />

      <div
        className={cn(
          "shell grid grid-cols-1 items-center gap-12 pb-10 pt-8 lg:pb-14 lg:pt-16",
          list && "lg:grid-cols-[minmax(0,1.1fr)_minmax(0,0.9fr)]",
        )}
      >
        <div>
          <p className="rise text-[14px] font-bold text-pink">{section.label}</p>
          <h1 id={titleId} className="type-display mt-4 text-[length:clamp(2.75rem,6.4vw,5.25rem)] font-extrabold leading-[0.95] tracking-tight">
            {/* Explicit spaces keep the lines as separate words for screen readers */}
            {section.lines.map((text, index) => (
              <Fragment key={index}>
                <span className="rise block" style={delay(index)}>
                  {text}
                </span>{" "}
              </Fragment>
            ))}
            {section.accent ? (
              <span className="rise block text-pink" style={delay(section.lines.length)}>
                {section.accent}
              </span>
            ) : null}
          </h1>
          <p className="rise mt-6 max-w-[42ch] text-[18px] leading-relaxed text-ink-soft" style={cssVar("--delay", `${after + 80}ms`)}>
            {section.body}
          </p>
          <div className="rise mt-8 flex flex-wrap gap-3" style={cssVar("--delay", `${after + 160}ms`)}>
            <ButtonLink href={section.primary.href} className="h-14 px-7 text-[16px]">
              {section.primary.label}
              <ArrowRightIcon className="size-[18px]" />
            </ButtonLink>
            {section.secondary ? (
              <ButtonLink href={section.secondary.href} variant="outline" className="glass-strong h-14 px-7 text-[16px]">
                {section.secondary.label}
              </ButtonLink>
            ) : null}
          </div>
        </div>

        {list ? (
          <div className="group relative mx-auto w-full max-w-md lg:mr-0">
            <ListPreview list={list} catalogue={catalogue} />
            {/* The mascot stands beside the list, presenting it. Decorative. */}
            <PencilMascot name="hero-mascot" className="absolute -bottom-4 -left-[8.5rem] hidden h-48 w-auto lg:block" />
          </div>
        ) : null}
      </div>

      <div className="shell">
        {/* Flat on the paper: two halves between thin rules, arriving after the headline. */}
        <div
          className={cn(
            "rise grid grid-cols-1 divide-y divide-ink/10 border-y border-ink/10",
            hasDeal && "sm:grid-cols-2 sm:divide-x sm:divide-y-0",
          )}
          style={cssVar("--delay", `${after + 160}ms`)}
        >
          <Deal {...section.deal} catalogue={catalogue} at={after + 160} />
          <div className={cn("flex items-center gap-4 py-5", hasDeal && "sm:pl-8")}>
            <PulseIcon className="pulse-line size-7 shrink-0 text-pink" strokeWidth={2} />
            <span className="min-w-0">
              <span className="block text-[15px] font-semibold">{section.liveStock.title}</span>
              <span className="block text-[13px] text-ink-soft">{section.liveStock.body}</span>
            </span>
          </div>
        </div>
      </div>
    </section>
  );
}
