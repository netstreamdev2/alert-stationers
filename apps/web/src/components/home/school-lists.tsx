import { formatRand, schoolListUnitCount, type Catalogue, type SchoolList } from "@alert/core";
import type { SchoolListsSection as Section } from "@alert/content";
import Link from "next/link";
import { CheckIcon } from "@/components/icons";
import { ArrowCircle, Label } from "@/components/ui";
import { getCatalogue } from "@/lib/catalogue";

function SchoolListTile({ list, catalogue }: { list: SchoolList; catalogue: Catalogue }) {
  const total = catalogue.schoolListTotalCents(list);
  const preview = list.items.slice(0, 4);

  return (
    <Link
      href={`/school-lists/${list.slug}`}
      aria-label={`${list.grade} list for ${list.school}: ${list.items.length} items, ${formatRand(total)}. View the list.`}
      className="group flex flex-col rounded-card border border-line bg-surface p-6 transition-[box-shadow,transform] duration-300 ease-glide hover:-translate-y-0.5 hover:shadow-lift lg:col-span-4"
    >
      <div className="flex items-start justify-between gap-4">
        <div>
          <p className="text-[13px] text-muted">{list.school}</p>
          <p className="type-accent mt-1 text-[2.375rem] leading-none">{list.grade}</p>
        </div>
        <ArrowCircle tone="paper" />
      </div>

      <ul className="mt-6 space-y-2.5">
        {preview.map((item) => (
          <li key={item.product} className="flex items-center gap-3 text-[14px]">
            <CheckIcon className="size-4 shrink-0 text-pink" strokeWidth={2.5} />
            <span className="min-w-0 flex-1 truncate">{catalogue.findProduct(item.product)?.name ?? "No longer stocked"}</span>
            <span className="tabular-nums text-muted">×{item.qty}</span>
          </li>
        ))}
      </ul>
      <p className="mt-3 text-[13px] text-muted">+ {list.items.length - preview.length} more</p>

      <div className="mt-auto flex items-end justify-between gap-4 border-t border-line pt-4">
        <div>
          <p className="text-[12px] text-muted">
            {list.items.length} items · {schoolListUnitCount(list)} units
          </p>
          <p className="text-xl font-semibold tabular-nums">{formatRand(total)}</p>
        </div>
        <span className="inline-flex h-11 items-center rounded-full bg-ink px-5 text-[14px] font-semibold text-paper">View list</span>
      </div>
    </Link>
  );
}

export async function SchoolListsSection({ section }: { section: Section }) {
  const catalogue = await getCatalogue();
  const titleId = `${section.id}-title`;
  return (
    <section aria-labelledby={titleId} className="reveal shell mt-16 lg:mt-24">
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
        <div className="flex flex-col justify-center pb-4 lg:col-span-4 lg:pb-0 lg:pr-8">
          <Label>{section.label}</Label>
          <h2 id={titleId} className="type-display mt-3 text-[2rem] font-extrabold leading-none sm:text-[2.5rem]">
            {section.heading.text}
            {section.heading.accent ? (
              <>
                {" "}
                <span className="type-accent text-pink">{section.heading.accent}</span>
              </>
            ) : null}
          </h2>
          <ol className="mt-7 space-y-5">
            {section.steps.map((step, index) => (
              <li key={index} className="flex gap-4">
                <span aria-hidden="true" className="type-accent w-7 shrink-0 text-[2.25rem] leading-[0.85] text-pink">
                  {index + 1}
                </span>
                <div>
                  <p className="font-semibold">{step.title}</p>
                  <p className="text-[14px] text-muted">{step.body}</p>
                </div>
              </li>
            ))}
          </ol>
        </div>
        {catalogue.schoolLists.map((list) => (
          <SchoolListTile key={list.slug} list={list} catalogue={catalogue} />
        ))}
      </div>
    </section>
  );
}
