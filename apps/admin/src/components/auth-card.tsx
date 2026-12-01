import Image from "next/image";
import type { ReactNode } from "react";

/** The frame around sign-in and MFA: a sheet of ruled paper with the badge. */
export function AuthCard({ eyebrow, title, children }: { eyebrow: string; title: ReactNode; children: ReactNode }) {
  return (
    <main className="grid min-h-dvh place-items-center bg-paper px-4 py-12">
      <div className="relative isolate w-full max-w-[26rem] overflow-hidden rounded-card bg-surface p-7 shadow-lift ring-1 ring-line sm:p-9">
        <span aria-hidden="true" className="pattern-ruled absolute inset-0 -z-10 [mask-image:linear-gradient(to_bottom,black,transparent_60%)]" />
        <span aria-hidden="true" className="absolute inset-y-0 left-5 -z-10 w-px bg-magenta/40" />
        <Image src="/brand/logo-badge.svg" alt="Alert Stationers" width={56} height={56} priority />
        <p className="eyebrow mt-6 flex items-center gap-2.5 text-pink">
          <span aria-hidden="true" className="h-px w-6 bg-current" />
          {eyebrow}
        </p>
        <h1 className="type-display mt-2 text-[2rem] font-extrabold leading-[1.02]">{title}</h1>
        <div className="mt-6">{children}</div>
      </div>
    </main>
  );
}
