"use client";

import { useEffect, useRef, useState } from "react";
import { DesktopIcon, ExternalIcon, PhoneIcon } from "@/components/icons";
import { cn } from "@/lib/cn";

const devices = {
  phone: { width: 390, label: "Phone", Icon: PhoneIcon },
  desktop: { width: 1280, label: "Desktop", Icon: DesktopIcon },
} as const;
type Device = keyof typeof devices;

/**
 * The real store, rendering this draft. Each save brings a new signed URL; the new page loads in
 * a hidden frame and swaps in when ready, so the preview never flashes blank.
 */
export function Preview({ src }: { src: string | null }) {
  const [device, setDevice] = useState<Device>("phone");
  const [shown, setShown] = useState(src);
  const box = useRef<HTMLDivElement>(null);
  const [boxWidth, setBoxWidth] = useState(0);

  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const observer = new ResizeObserver(([entry]) => setBoxWidth(entry?.contentRect.width ?? 0));
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  // A newer URL than the one on screen is loading in the hidden frame.
  const loading = src && src !== shown ? src : null;
  const width = devices[device].width;
  const scale = boxWidth > 0 ? Math.min(1, boxWidth / width) : 1;

  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="flex items-center justify-between gap-3 pb-3">
        <p className="eyebrow flex items-center gap-2.5 text-muted">
          <span aria-hidden="true" className="h-px w-6 bg-current" />
          Preview{loading ? " · updating" : ""}
        </p>
        <div className="flex items-center gap-1">
          {(Object.keys(devices) as Device[]).map((key) => {
            const { label, Icon } = devices[key];
            return (
              <button
                key={key}
                type="button"
                aria-pressed={device === key}
                onClick={() => setDevice(key)}
                className="inline-flex h-8 items-center gap-1.5 rounded-lg px-2.5 text-[13px] font-semibold text-muted aria-pressed:bg-ink aria-pressed:text-paper"
              >
                <Icon className="size-4" />
                {label}
              </button>
            );
          })}
          {shown ? (
            <a
              href={shown}
              target="_blank"
              rel="noopener noreferrer"
              aria-label="Open the preview in a new tab"
              title="Open in a new tab"
              className="ml-1 inline-flex size-8 items-center justify-center rounded-lg text-muted hover:bg-ink/5 hover:text-ink"
            >
              <ExternalIcon className="size-4" />
            </a>
          ) : null}
        </div>
      </div>

      <div ref={box} className="relative min-h-0 flex-1 overflow-hidden rounded-2xl bg-ink/5 ring-1 ring-line">
        {shown || loading ? (
          <div
            className={cn("absolute left-1/2 top-0 origin-top", device === "phone" && "mt-3")}
            style={{ width, height: `${100 / scale}%`, transform: `translateX(-50%) scale(${scale})` }}
          >
            {[shown, loading].map((url, i) =>
              url ? (
                <iframe
                  key={url}
                  src={url}
                  title={i === 0 ? "Store preview" : "Store preview, updating"}
                  aria-hidden={i === 1}
                  tabIndex={i === 1 ? -1 : undefined}
                  onLoad={() => {
                    if (i === 1) setShown(url);
                  }}
                  className={cn(
                    "absolute inset-0 h-full w-full bg-paper",
                    device === "phone" && "rounded-[2rem] ring-8 ring-device",
                    i === 1 && "invisible",
                  )}
                />
              ) : null,
            )}
          </div>
        ) : (
          <p className="grid h-full place-items-center px-6 text-center text-[14px] text-muted">The preview appears after your first change is saved.</p>
        )}
      </div>
    </div>
  );
}
