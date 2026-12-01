import { formatRand, schoolListUnitCount } from "@alert/core";
import type { AppPromoSection } from "@alert/content";
import { ArrowRightIcon, CheckIcon } from "@/components/icons";
import { ButtonLink, Label } from "@/components/ui";
import { getCatalogue } from "@/lib/catalogue";
import { ScanDemo } from "./scan-demo";

export async function AppPromo({ section }: { section: AppPromoSection }) {
  const catalogue = await getCatalogue();
  const list = catalogue.findSchoolList(section.schoolList);
  const rows = list?.items.flatMap((item) => {
    const product = catalogue.findProduct(item.product);
    return product ? [{ name: product.name, qty: item.qty }] : [];
  });
  const titleId = `${section.id}-title`;

  return (
    <section aria-labelledby={titleId} className="reveal shell mt-16 lg:mt-24">
      <div className="relative isolate overflow-hidden rounded-card bg-contrast text-on-contrast">
        <span aria-hidden="true" className="rule-light pattern-dots absolute inset-0 -z-10" />
        <div className="grid grid-cols-1 items-center gap-10 p-6 sm:p-10 lg:grid-cols-[minmax(0,0.9fr)_minmax(0,1.1fr)] lg:gap-14 lg:p-14">
          <div>
            <Label tone="on-contrast">{section.label}</Label>
            <h2 id={titleId} className="type-display mt-3 text-[length:clamp(2.25rem,4.5vw,3.5rem)] font-extrabold leading-[0.98]">
              {section.heading.text}
              {section.heading.accent ? (
                <>
                  {" "}
                  <span className="type-accent block text-pink-bright">{section.heading.accent}</span>
                </>
              ) : null}
            </h2>
            <p className="mt-5 max-w-[44ch] text-[17px] leading-relaxed text-contrast-muted">{section.body}</p>
            <ul className="mt-7 space-y-3">
              {section.benefits.map((benefit, index) => (
                <li key={index} className="flex items-center gap-3 text-[15px] font-semibold">
                  <CheckIcon className="size-[18px] shrink-0 text-pink-bright" strokeWidth={2.5} />
                  {benefit}
                </li>
              ))}
            </ul>
            <div className="mt-8 flex flex-wrap items-center gap-x-5 gap-y-3">
              <ButtonLink href={section.primary.href} variant="inverse">
                {section.primary.label}
                <ArrowRightIcon className="size-[18px]" />
              </ButtonLink>
              {section.note ? <p className="text-[14px] text-contrast-muted">{section.note}</p> : null}
            </div>
            {list ? (
              <p className="sr-only">
                Animation: a phone scans a printed {list.grade} stationery list, ticks off each item, and adds all {list.items.length} to the bag.
              </p>
            ) : null}
          </div>

          {list && rows ? (
            <ScanDemo
              school={list.school}
              grade={list.grade}
              rows={rows}
              totalLabel={formatRand(catalogue.schoolListTotalCents(list))}
              units={schoolListUnitCount(list)}
            />
          ) : null}
        </div>
      </div>
    </section>
  );
}
