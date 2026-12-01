import { formatRand, percentOff, type Catalogue } from "@alert/core";
import type { HeroSection } from "@alert/content";
import Link from "next/link";
import { Fragment } from "react";
import { ArrowRightIcon, ClockIcon } from "@/components/icons";
import { Countdown } from "@/components/product/countdown";
import { ArrowCircle, ButtonLink, Label, LiveLabel } from "@/components/ui";
import { getCatalogue } from "@/lib/catalogue";
import { cssVar } from "@/lib/style";
import { ListPreview } from "./list-preview";

/** A countdown deal card. Shows nothing if the product is gone or no longer on a timed special. */
function DealCard({ label, product: slug, catalogue }: HeroSection["deal"] & { catalogue: Catalogue }) {
  const planner = catalogue.findProduct(slug);
  const special = planner?.special;
  if (!planner || !special?.endsAt) return null;
  const discount = percentOff(planner.priceCents, special.priceCents);

  return (
    <Link
      href={`/product/${planner.slug}`}
      className="group relative isolate flex min-h-[15rem] flex-col overflow-hidden rounded-card bg-brand p-6 text-on-brand sm:min-h-[17rem] sm:p-7"
    >
      <span aria-hidden="true" className="rule-light pattern-ruled absolute inset-0 -z-10" />
      <div className="flex items-center justify-between gap-3">
        <Label tone="on-brand">{label}</Label>
        <ArrowCircle tone="on-brand" />
      </div>
      <p className="type-display mt-auto pt-8 text-[length:clamp(4rem,9vw,5.25rem)] font-extrabold italic leading-[0.85]">
        −{discount}%
      </p>
      <p className="mt-3 text-[17px] font-semibold">{planner.name}</p>
      <p className="mt-1 text-[15px]">
        <span className="font-semibold tabular-nums">{formatRand(special.priceCents)}</span>
        <span className="sr-only">, was</span> <s className="tabular-nums opacity-75">{formatRand(planner.priceCents)}</s>
      </p>
      <p className="mt-5 flex items-center gap-2 border-t border-on-brand/25 pt-4 text-[14px] font-semibold">
        <ClockIcon className="size-[18px]" />
        <Countdown endsAt={special.endsAt} seconds />
      </p>
    </Link>
  );
}

function LiveStock({ title, body }: HeroSection["liveStock"]) {
  return (
    <div className="relative isolate flex min-h-[15rem] flex-col overflow-hidden rounded-card bg-tint-sky p-6 sm:min-h-[17rem] sm:p-7">
      <span aria-hidden="true" className="pattern-grid absolute inset-0 -z-10 [mask-image:linear-gradient(to_bottom,black,transparent_80%)]" />
      <LiveLabel />
      <p className="type-display mt-auto pt-8 text-[1.75rem] font-extrabold leading-[1.05]">{title}</p>
      <p className="mt-2 text-[15px] text-ink-soft">{body}</p>
    </div>
  );
}

export async function Hero({ section }: { section: HeroSection }) {
  const catalogue = await getCatalogue();
  const list = catalogue.findSchoolList(section.schoolList);
  const titleId = `${section.id}-title`;
  // Each line rises a beat after the one before it.
  const delay = (index: number) => cssVar("--delay", `${80 * (index + 1)}ms`);
  const after = 80 * (section.lines.length + (section.accent ? 1 : 0));

  return (
    <section aria-labelledby={titleId} className="shell pt-1 lg:pt-3">
      <div className="grid grid-cols-1 gap-4 xl:grid-cols-12">
        <div className="@container relative isolate overflow-hidden rounded-card bg-contrast text-on-contrast xl:col-span-8">
          {/* Exercise-book page: faint rules and a pink margin line */}
          <span
            aria-hidden="true"
            className="rule-light pattern-ruled absolute inset-0 -z-10 [mask-image:linear-gradient(to_bottom,black_35%,transparent)]"
          />
          <span aria-hidden="true" className="absolute inset-y-0 left-3 -z-10 w-px bg-magenta/45 sm:left-7 lg:left-9" />

          <div className="grid grid-cols-1 gap-10 p-6 pb-8 sm:p-10 md:grid-cols-[minmax(0,1.15fr)_minmax(0,0.85fr)] lg:p-12">
            <div className="flex flex-col">
              <Label tone="on-contrast" className="rise">
                {section.label}
              </Label>
              <h1
                id={titleId}
                className="type-display mt-6 text-[length:clamp(2.5rem,7.2cqi,4.25rem)] font-extrabold leading-[0.95]"
              >
                {/* Explicit spaces keep the lines as separate words for screen readers */}
                {section.lines.map((text, index) => (
                  <Fragment key={index}>
                    <span className="rise block" style={delay(index)}>
                      {text}
                    </span>{" "}
                  </Fragment>
                ))}
                {section.accent ? (
                  <span className="rise block" style={delay(section.lines.length)}>
                    <span className="swipe type-accent">{section.accent}</span>
                  </span>
                ) : null}
              </h1>
              <p className="rise mt-6 max-w-[36ch] text-[17px] leading-relaxed text-contrast-muted" style={cssVar("--delay", `${after + 80}ms`)}>
                {section.body}
              </p>
              <div className="rise mt-8 flex flex-wrap gap-3" style={cssVar("--delay", `${after + 160}ms`)}>
                <ButtonLink href={section.primary.href} variant="inverse">
                  {section.primary.label}
                  <ArrowRightIcon className="size-[18px]" />
                </ButtonLink>
                {section.secondary ? (
                  <ButtonLink href={section.secondary.href} variant="ghost-on-contrast">
                    {section.secondary.label}
                  </ButtonLink>
                ) : null}
              </div>
            </div>

            {list ? (
              <div className="flex items-end justify-center md:items-center">
                <ListPreview list={list} catalogue={catalogue} />
              </div>
            ) : null}
          </div>
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:col-span-4 xl:grid-cols-1 xl:grid-rows-2">
          <DealCard {...section.deal} catalogue={catalogue} />
          <LiveStock {...section.liveStock} />
        </div>
      </div>
    </section>
  );
}
