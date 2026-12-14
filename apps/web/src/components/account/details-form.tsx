"use client";

import { useState, useTransition } from "react";
import { saveProfile } from "@/app/actions/profile";
import { Field, inputClass } from "@/components/checkout/fields";
import { Label } from "@/components/ui";
import { cn } from "@/lib/cn";

interface Details {
  fullName: string;
  phone: string;
  marketingConsent: boolean;
}

/** Name, mobile and marketing choice. The email is the sign-in address, shown but not edited here. */
export function DetailsForm({ email, initial, consentChangedAt }: { email: string; initial: Details; consentChangedAt: string | null }) {
  const [details, setDetails] = useState(initial);
  const [saved, setSaved] = useState(initial);
  const [fields, setFields] = useState<Partial<Record<"fullName" | "phone", string>>>({});
  const [message, setMessage] = useState<{ text: string; error: boolean } | null>(null);
  const [pending, startTransition] = useTransition();
  const dirty = details.fullName !== saved.fullName || details.phone !== saved.phone || details.marketingConsent !== saved.marketingConsent;

  function submit(event: React.FormEvent) {
    event.preventDefault();
    setMessage(null);
    startTransition(async () => {
      const result = await saveProfile(details);
      if (result.ok) {
        setFields({});
        setSaved(details);
        setMessage({ text: "Saved.", error: false });
      } else {
        setFields(result.fields ?? {});
        setMessage({ text: result.error, error: true });
      }
    });
  }

  return (
    <form onSubmit={submit} noValidate className="space-y-10">
      <section aria-labelledby="details-title">
        <Label>Your details</Label>
        <h2 id="details-title" className="sr-only">
          Your details
        </h2>
        <div className="mt-4 grid grid-cols-1 gap-5 border-t border-ink/10 pt-6 sm:grid-cols-2">
          <Field label="Full name" error={fields.fullName} hint="Orders and collections go under this name" className="sm:col-span-2">
            {(p) => (
              <input
                {...p}
                className={inputClass}
                autoComplete="name"
                maxLength={60}
                value={details.fullName}
                onChange={(e) => setDetails({ ...details, fullName: e.target.value })}
              />
            )}
          </Field>
          <Field label="Mobile number" error={fields.phone} hint="For delivery and collection updates">
            {(p) => (
              <input
                {...p}
                className={inputClass}
                type="tel"
                inputMode="tel"
                autoComplete="tel"
                placeholder="082 123 4567"
                maxLength={20}
                value={details.phone}
                onChange={(e) => setDetails({ ...details, phone: e.target.value })}
              />
            )}
          </Field>
          <div>
            <p className="text-[14px] font-semibold">Email</p>
            <p className="mt-1.5 flex h-12 items-center truncate rounded-2xl bg-ink/4 px-4 text-[15px] text-ink-soft" title={email}>
              {email}
            </p>
            <p className="mt-1.5 text-[13px] text-muted">You sign in with this. Changing it comes later.</p>
          </div>
        </div>
      </section>

      <section aria-labelledby="marketing-title">
        <Label>Marketing</Label>
        <h2 id="marketing-title" className="sr-only">
          Marketing
        </h2>
        <div className="mt-4 border-t border-ink/10 pt-6">
          <label className="flex cursor-pointer items-center justify-between gap-5">
            <span>
              <span className="block text-[16px] font-semibold">Specials and school-list reminders</span>
              <span className="mt-1 block text-[14px] text-muted">Off unless you switch it on. Change your mind any time.</span>
            </span>
            <input
              type="checkbox"
              role="switch"
              checked={details.marketingConsent}
              onChange={(e) => setDetails({ ...details, marketingConsent: e.target.checked })}
              className={cn(
                "relative h-7 w-12 shrink-0 cursor-pointer appearance-none rounded-full bg-line-strong transition-colors duration-200 ease-glide",
                "before:absolute before:top-1 before:left-1 before:size-5 before:rounded-full before:bg-surface before:shadow-sm before:transition-transform before:duration-200 before:ease-glide",
                "checked:bg-brand checked:before:translate-x-5 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-pink",
              )}
            />
          </label>
          {consentChangedAt ? <p className="mt-3 text-[13px] text-muted">Last changed {consentChangedAt}</p> : null}
        </div>
      </section>

      <div className="flex flex-wrap items-center gap-4">
        <button
          type="submit"
          disabled={pending || !dirty}
          className="inline-flex h-12 items-center justify-center rounded-full bg-ink px-7 text-[15px] font-semibold text-paper transition-[transform,background-color] duration-200 ease-glide hover:bg-ink-soft active:scale-[0.98] disabled:opacity-50"
        >
          {pending ? "Saving…" : "Save changes"}
        </button>
        {message ? (
          <p role={message.error ? "alert" : "status"} className={cn("text-[14px] font-semibold", message.error ? "text-error" : "text-success")}>
            {message.text}
          </p>
        ) : null}
      </div>
    </form>
  );
}
