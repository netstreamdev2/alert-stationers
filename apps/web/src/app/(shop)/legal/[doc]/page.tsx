import { POLICY_DOCS, POLICY_KEYS, isPolicyKey } from "@alert/core/policies";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { Breadcrumbs, Label } from "@/components/ui";

/** Policies: the same text as the app's /legal screens, from @alert/core/policies. */
export function generateStaticParams() {
  return POLICY_KEYS.map((doc) => ({ doc }));
}

export async function generateMetadata({ params }: PageProps<"/legal/[doc]">): Promise<Metadata> {
  const { doc } = await params;
  return isPolicyKey(doc) ? { title: POLICY_DOCS[doc].title } : {};
}

/** An instant shell; the URL param is read inside Suspense (the same pattern as product pages). */
export default function PolicyPage({ params }: PageProps<"/legal/[doc]">) {
  return (
    <div className="shell pt-4 pb-6">
      <Suspense fallback={<div aria-busy="true" className="mx-auto mt-10 h-96 max-w-2xl animate-pulse rounded-card bg-line/50" />}>
        <Policy params={params} />
      </Suspense>
    </div>
  );
}

async function Policy({ params }: { params: PageProps<"/legal/[doc]">["params"] }) {
  const { doc } = await params;
  if (!isPolicyKey(doc)) notFound();
  const page = POLICY_DOCS[doc];

  return (
    <>
      <Breadcrumbs trail={[{ href: "/", label: "Home" }, { label: page.title }]} />
      <article className="mx-auto mt-6 max-w-2xl">
        <Label>{page.title}</Label>
        <h1 className="type-display mt-3 text-[2.5rem] font-extrabold leading-none">
          {page.heading} <span className="type-accent text-pink">{page.accent}</span>
        </h1>
        <p className="mt-4 text-[17px] text-ink-soft">{page.intro}</p>

        {page.sections.map((section) => (
          <section key={section.heading} className="mt-10">
            <h2 className="type-display text-[1.375rem] font-extrabold">{section.heading}</h2>
            <ul className="mt-3 space-y-2.5">
              {section.lines.map((line) => (
                <li key={line} className="flex gap-3 text-[16px] text-ink-soft">
                  <span aria-hidden="true" className="font-bold text-pink">
                    —
                  </span>
                  <span>{line}</span>
                </li>
              ))}
            </ul>
          </section>
        ))}

        <p className="mt-12 border-t border-line pt-6 text-[14px] text-muted">{page.pending}</p>
      </article>
    </>
  );
}
