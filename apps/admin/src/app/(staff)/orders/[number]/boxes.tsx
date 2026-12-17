"use client";

import {
  BLANK_BOX,
  boxesFromDrafts,
  describeBox,
  draftFromBox,
  gramsToKg,
  MAX_BOXES,
  PACKING_BOXES,
  recordedShippingKg,
  type BoxDraft,
  type PackingBoxKey,
  type RecordedBox,
} from "@alert/core/courier";
import { formatKg } from "@alert/core/delivery";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { Button, Segmented } from "@/components/ui";
import { cn } from "@/lib/cn";
import { saveParcels } from "../actions";

type Size = PackingBoxKey | "other";
const SIZES: { value: Size; label: string }[] = [
  ...PACKING_BOXES.map((b) => ({ value: b.key, label: b.label.replace(" box", "") })),
  { value: "other", label: "Other" },
];

/**
 * The boxes a courier order goes in: each one's size and its weight on the scale, packing included.
 * They go to the courier when it's booked, and they teach the store what its products weigh (the
 * database compares them with the estimate once the order is packed). Editable until the courier is
 * booked.
 */
export function Boxes({
  orderId,
  recorded,
  suggested,
  editable,
}: {
  orderId: string;
  recorded: RecordedBox[];
  /** The boxes the parcel rule would choose for what's in the order: where weighing starts. */
  suggested: BoxDraft[];
  editable: boolean;
}) {
  const router = useRouter();
  const [editing, setEditing] = useState(editable && recorded.length === 0);
  const start = () => (recorded.length > 0 ? recorded.map(draftFromBox) : suggested.length > 0 ? suggested : [BLANK_BOX]);
  const [drafts, setDrafts] = useState<BoxDraft[]>(start);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  const set = (i: number, change: Partial<BoxDraft>) => setDrafts((all) => all.map((d, j) => (j === i ? { ...d, ...change } : d)));

  const save = () => {
    const boxes = boxesFromDrafts(drafts);
    if (typeof boxes === "string") {
      setError(boxes);
      return;
    }
    startTransition(async () => {
      setError(null);
      const result = await saveParcels(orderId, boxes);
      if (!result.ok) {
        setError(result.error);
        return;
      }
      setEditing(false);
      router.refresh();
    });
  };

  if (!editing) {
    const kg = recordedShippingKg(recorded);
    return (
      <div className="space-y-3">
        {recorded.length === 0 ? (
          <p className="text-[14px] text-muted">No boxes recorded.</p>
        ) : (
          <>
            <ol className="divide-y divide-line text-[14px]">
              {recorded.map((b, i) => (
                <li key={i} className="flex items-baseline justify-between gap-3 py-2">
                  <span className="min-w-0">{describeBox(b)}</span>
                  <span className="shrink-0 font-semibold tabular-nums">{gramsToKg(b.weightGrams)}&nbsp;kg</span>
                </li>
              ))}
            </ol>
            <p className="text-[13px] text-muted">
              Ships at {formatKg(kg)}: the weight, or the size (L × W × H ÷ 5000) if that&rsquo;s more.
            </p>
          </>
        )}
        {editable ? (
          <Button
            variant="outline"
            onClick={() => {
              setDrafts(start());
              setError(null);
              setEditing(true);
            }}
          >
            {recorded.length === 0 ? "Weigh the boxes" : "Change the boxes"}
          </Button>
        ) : null}
      </div>
    );
  }

  return (
    <div className="space-y-5">
      <p className="text-[14px] text-ink-soft">
        Put each packed box on the scale, packing and all. Its size and weight go to the courier.
      </p>
      <ol className="space-y-5">
        {drafts.map((d, i) => (
          <li key={i} className={cn("space-y-3", i > 0 && "border-t border-line pt-5")}>
            <div className="flex items-baseline justify-between gap-3">
              <p className="text-[13px] font-bold">Box {i + 1}</p>
              {drafts.length > 1 ? (
                <button
                  type="button"
                  className="text-[13px] font-semibold text-muted underline-offset-4 hover:text-ink hover:underline"
                  onClick={() => setDrafts((all) => all.filter((_, j) => j !== i))}
                >
                  Remove
                </button>
              ) : null}
            </div>
            <Segmented label="Size" value={d.size} onChange={(size) => set(i, { size })} options={SIZES} />
            {d.size === "other" ? (
              <div className="grid grid-cols-3 gap-2">
                {(["l", "w", "h"] as const).map((k) => (
                  <label key={k} className="block min-w-0">
                    <span className="text-[13px] font-semibold">{k === "l" ? "Length" : k === "w" ? "Width" : "Height"} (cm)</span>
                    <input
                      inputMode="numeric"
                      value={d[k]}
                      onChange={(e) => set(i, { [k]: e.target.value })}
                      className="mt-1.5 h-11 w-full rounded-xl border border-line-strong bg-surface px-3 text-[15px] tabular-nums focus:border-ink focus:outline-none focus:ring-2 focus:ring-pink/25"
                    />
                  </label>
                ))}
              </div>
            ) : (
              <p className="text-[12px] text-muted">
                {(() => {
                  const b = PACKING_BOXES.find((p) => p.key === d.size)!;
                  return `${b.lengthCm} × ${b.widthCm} × ${b.heightCm} cm`;
                })()}
              </p>
            )}
            <label className="block max-w-40">
              <span className="text-[13px] font-semibold">Weight on the scale (kg)</span>
              <input
                inputMode="decimal"
                placeholder="2.35"
                value={d.kg}
                onChange={(e) => set(i, { kg: e.target.value })}
                className="mt-1.5 h-11 w-full rounded-xl border border-line-strong bg-surface px-3 text-[15px] tabular-nums focus:border-ink focus:outline-none focus:ring-2 focus:ring-pink/25"
              />
            </label>
          </li>
        ))}
      </ol>
      {drafts.length < MAX_BOXES ? (
        <button
          type="button"
          className="text-[14px] font-semibold text-pink underline-offset-4 hover:underline"
          onClick={() => setDrafts((all) => [...all, BLANK_BOX])}
        >
          + Another box
        </button>
      ) : null}
      {error ? (
        <p role="alert" className="text-[13px] font-semibold text-error">
          {error}
        </p>
      ) : null}
      <div className="flex gap-2">
        {recorded.length > 0 ? (
          <Button
            variant="quiet"
            onClick={() => {
              setDrafts(recorded.map(draftFromBox));
              setError(null);
              setEditing(false);
            }}
          >
            Cancel
          </Button>
        ) : null}
        <Button variant="ink" className="flex-1" disabled={pending} onClick={save}>
          {pending ? "Saving…" : drafts.length === 1 ? "Save the box" : `Save ${drafts.length} boxes`}
        </Button>
      </div>
    </div>
  );
}
