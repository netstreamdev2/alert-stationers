import { formatRand, schoolListUnitCount, type Catalogue, type SchoolList } from "@alert/core";
import Link from "next/link";
import { ArrowRightIcon } from "@/components/icons";
import { cssVar } from "@/lib/style";

/** The hero's school list on frosted glass: its items tick themselves off one by one on load. */
export function ListPreview({ list, catalogue }: { list: SchoolList; catalogue: Catalogue }) {
  const total = catalogue.schoolListTotalCents(list);
  const units = schoolListUnitCount(list);
  const preview = list.items.slice(0, 6);
  const more = list.items.length - preview.length;

  return (
    <Link
      href={`/school-lists/${list.slug}`}
      aria-label={`${list.grade} list for ${list.school}: ${list.items.length} items, ${formatRand(total)}. View the list.`}
      className="glass group/list relative block w-full rounded-card p-6 text-ink transition-transform duration-500 ease-snap hover:-translate-y-1 motion-reduce:transition-none"
    >
      <div className="flex items-start justify-between gap-4">
        <div>
          <p className="text-[13px] font-medium text-muted">{list.school}</p>
          <p className="type-display mt-0.5 text-[1.75rem] font-extrabold leading-none">{list.grade}</p>
        </div>
        <p className="pt-1 text-[13px] font-semibold text-pink">{list.items.length} items</p>
      </div>

      <ul className="mt-5 divide-y divide-ink/8">
        {preview.map((item, index) => (
          <li key={item.product} className="flex items-center gap-3 py-2.5 text-[14px]">
            <span
              aria-hidden="true"
              className="tick inline-flex size-[18px] shrink-0 items-center justify-center rounded-md border border-line-strong text-on-brand"
              style={cssVar("--d", `${700 + index * 140}ms`)}
            >
              <svg viewBox="0 0 24 24" className="size-3.5" fill="none" stroke="currentColor" strokeWidth={3} strokeLinecap="round" strokeLinejoin="round">
                <path d="m5 12.5 4.5 4.5L19 7.5" />
              </svg>
            </span>
            <span className="min-w-0 flex-1 truncate">{catalogue.findProduct(item.product)?.name ?? "No longer stocked"}</span>
            <span className="tabular-nums text-muted">×{item.qty}</span>
          </li>
        ))}
      </ul>
      {more > 0 ? <p className="pt-2 text-[13px] text-muted">+ {more} more on the list</p> : null}

      <div className="mt-4 flex items-center justify-between gap-3 border-t border-ink/10 pt-4">
        <div>
          <p className="text-[12px] text-muted">
            {list.items.length} items · {units} units
          </p>
          <p className="text-[20px] font-bold tabular-nums">{formatRand(total)}</p>
        </div>
        <span className="inline-flex h-11 items-center gap-1.5 rounded-full bg-ink px-5 text-[14px] font-semibold text-paper">
          View list
          <ArrowRightIcon className="size-4 transition-transform duration-200 group-hover/list:translate-x-0.5" />
        </span>
      </div>
    </Link>
  );
}
