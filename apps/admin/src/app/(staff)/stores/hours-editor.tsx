"use client";

import { WEEKDAYS } from "@alert/core/stores";
import { Switch } from "@/components/switch";
import { cn } from "@/lib/cn";

export interface DayDraft {
  on: boolean;
  opens: string;
  closes: string;
}

export const closedWeek = (): DayDraft[] => WEEKDAYS.map(() => ({ on: false, opens: "08:00", closes: "17:00" }));

/** Hours as saved (only the open days) → seven editable days. */
export function toWeek(hours: { weekday: number; opens: string; closes: string }[]): DayDraft[] {
  return WEEKDAYS.map((_, weekday) => {
    const h = hours.find((x) => x.weekday === weekday);
    return h ? { on: true, opens: h.opens, closes: h.closes } : { on: false, opens: "08:00", closes: "17:00" };
  });
}

const timeInput =
  "h-10 w-[6.5rem] rounded-xl border border-line-strong bg-surface px-2.5 text-[15px] tabular-nums text-ink focus:border-ink focus:outline-none focus:ring-2 focus:ring-pink/25";

/** Seven days, Monday first: open or closed, and from when to when. One range a day. */
export function HoursEditor({ week, onChange, name }: { week: DayDraft[]; onChange: (week: DayDraft[]) => void; name: string }) {
  const set = (i: number, change: Partial<DayDraft>) => onChange(week.map((d, j) => (j === i ? { ...d, ...change } : d)));
  const monday = week[0]!;
  return (
    <div>
      <ul className="divide-y divide-line border-y border-line">
        {week.map((d, i) => {
          const bad = d.on && d.closes <= d.opens;
          return (
            <li key={WEEKDAYS[i]} className="flex min-h-14 flex-wrap items-center gap-x-4 gap-y-2 py-2">
              <span className="w-24 text-[14px] font-semibold">{WEEKDAYS[i]}</span>
              <Switch checked={d.on} onChange={(on) => set(i, { on })} label={`${name}: open on ${WEEKDAYS[i]}`} hideLabel />
              {d.on ? (
                <span className="flex items-center gap-2">
                  <input
                    type="time"
                    aria-label={`${name}: ${WEEKDAYS[i]} from`}
                    value={d.opens}
                    onChange={(e) => set(i, { opens: e.target.value })}
                    className={timeInput}
                  />
                  <span className="text-muted">to</span>
                  <input
                    type="time"
                    aria-label={`${name}: ${WEEKDAYS[i]} until`}
                    value={d.closes}
                    onChange={(e) => set(i, { closes: e.target.value })}
                    className={cn(timeInput, bad && "border-error")}
                  />
                  {bad ? <span className="text-[13px] font-semibold text-error">Closes before it opens</span> : null}
                </span>
              ) : (
                <span className="text-[14px] text-muted">Closed</span>
              )}
            </li>
          );
        })}
      </ul>
      <div className="mt-3 flex flex-wrap gap-x-5 gap-y-2 text-[13px] font-semibold">
        <button
          type="button"
          disabled={!monday.on}
          onClick={() => onChange(week.map((d, i) => (i >= 1 && i <= 4 ? { ...monday } : d)))}
          className="text-ink underline decoration-ink/30 underline-offset-4 hover:decoration-ink disabled:text-muted disabled:no-underline"
        >
          Copy Monday to Tuesday–Friday
        </button>
        <button
          type="button"
          onClick={() => onChange(closedWeek())}
          className="text-muted underline decoration-ink/20 underline-offset-4 hover:text-ink"
        >
          Clear the week
        </button>
      </div>
    </div>
  );
}

/** The days that are open, as the database takes them. */
export function fromWeek(week: DayDraft[], kind: "open" | "collect") {
  return week.flatMap((d, weekday) => (d.on ? [{ kind, weekday, opens: d.opens, closes: d.closes }] : []));
}
