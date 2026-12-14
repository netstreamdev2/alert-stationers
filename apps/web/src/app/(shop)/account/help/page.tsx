import { HELP_QUESTIONS } from "@alert/core/policies";
import type { Metadata } from "next";
import { AccountHeader } from "@/components/account/account-page";
import { PlusIcon } from "@/components/icons";
import { Label } from "@/components/ui";

export const metadata: Metadata = { title: "Help & support" };

/** The same answers as the app's help screen (@alert/core/policies). Open to everyone, signed in or not. */
export default function HelpPage() {
  return (
    <div>
      <AccountHeader title="How can we" accent="help?" eyebrow="Help & support" short="Help & support" lead="Quick answers first. Talking to the store comes next." />

      <section aria-labelledby="faq-title" className="mt-8">
        <Label>Common questions</Label>
        <h2 id="faq-title" className="sr-only">
          Common questions
        </h2>
        <div className="mt-4 divide-y divide-ink/10 border-y border-ink/10">
          {HELP_QUESTIONS.map((item) => (
            <details key={item.q} className="group">
              <summary className="flex cursor-pointer list-none items-center justify-between gap-4 py-5 text-[16px] font-semibold hover:bg-ink/4 [&::-webkit-details-marker]:hidden">
                {item.q}
                <PlusIcon className="size-5 shrink-0 text-muted transition-transform duration-200 ease-glide group-open:rotate-45 group-open:text-pink" />
              </summary>
              <p className="pb-5 text-[15px] text-ink-soft">{item.a}</p>
            </details>
          ))}
        </div>
      </section>

      <section aria-labelledby="contact-title" className="mt-10">
        <Label>Talk to the store</Label>
        <div className="mt-4 border-t border-ink/10 pt-6">
          <h2 id="contact-title" className="text-[17px] font-semibold">
            Contact details are on their way
          </h2>
          <p className="mt-1 text-[15px] text-ink-soft">
            The store&rsquo;s contact details and hours will appear here once Alert Stationers confirms them, along with a way to ask about a specific order.
          </p>
        </div>
      </section>
    </div>
  );
}
