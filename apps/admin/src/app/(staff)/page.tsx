import Link from "next/link";
import { requireStaff } from "@/lib/staff";

export default async function OverviewPage() {
  const staff = await requireStaff();
  return (
    <div className="mx-auto max-w-4xl px-5 py-10 lg:px-10 lg:py-14">
      <p className="eyebrow flex items-center gap-2.5 text-pink">
        <span aria-hidden="true" className="h-px w-6 bg-current" />
        Overview
      </p>
      <h1 className="type-display mt-2 text-[2.5rem] font-extrabold leading-none">
        Hello, <span className="type-accent text-pink">{staff.displayName.split(" ")[0]}.</span>
      </h1>
      <div className="mt-10 grid grid-cols-1 gap-4 sm:grid-cols-2">
        <Link
          href="/content/home"
          className="group relative isolate overflow-hidden rounded-card bg-tint-blush p-6 transition-shadow hover:shadow-lift"
        >
          <span aria-hidden="true" className="pattern-dots absolute inset-0 -z-10 [mask-image:linear-gradient(to_bottom,black,transparent)]" />
          <p className="type-display text-2xl font-extrabold">Home page</p>
          <p className="mt-1 text-[14px] text-ink-soft">Arrange sections, edit words, add banners, and publish live.</p>
        </Link>
      </div>
    </div>
  );
}
