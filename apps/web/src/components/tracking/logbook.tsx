import type { TrackingView } from "@alert/core/tracking";
import { cn } from "@/lib/cn";

/** What has happened to the parcel, newest first, day by day. */
export function Logbook({ days }: { days: TrackingView["days"] }) {
  if (days.length === 0) return <p className="mt-4 text-[15px] text-muted">Nothing yet. The courier’s first update shows here.</p>;
  return (
    <ol className="mt-4">
      {days.map((day, d) => (
        <li key={day.day} className={cn(d > 0 && "mt-6 border-t border-ink/10 pt-5")}>
          <h3 className="text-[14px] font-bold">{day.day}</h3>
          <ol className="mt-3 space-y-4">
            {day.events.map((e, i) => {
              const newest = d === 0 && i === 0;
              return (
                <li key={`${e.at}-${e.text}`} className="grid grid-cols-[3.25rem_minmax(0,1fr)] items-baseline gap-x-3">
                  <time dateTime={e.at} className={cn("text-[14px] tabular-nums", newest ? "font-bold text-pink" : "text-muted")}>
                    {e.time}
                  </time>
                  <div className={cn(newest && "fade-in")}>
                    <p className={cn("leading-snug", newest ? "text-[17px] font-bold" : "text-[15px] text-ink-soft")}>{e.text}</p>
                    {e.place ? <p className="mt-0.5 text-[13px] text-muted">{e.place}</p> : null}
                  </div>
                </li>
              );
            })}
          </ol>
        </li>
      ))}
    </ol>
  );
}
