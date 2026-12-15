"use client";

import { useState, useTransition } from "react";
import { revealContact, type Contact } from "../actions";

/** Contact details stay hidden until asked for, and each look is recorded in the audit log. */
export function ContactReveal({ userId }: { userId: string }) {
  const [contact, setContact] = useState<Contact | null>(null);
  const [error, setError] = useState("");
  const [pending, start] = useTransition();
  if (contact) {
    return (
      <dl className="grid grid-cols-1 gap-x-8 gap-y-3 sm:grid-cols-3">
        <div>
          <dt className="text-[13px] text-muted">Email</dt>
          <dd className="break-all text-[15px] font-semibold">{contact.email}</dd>
        </div>
        <div>
          <dt className="text-[13px] text-muted">Name</dt>
          <dd className="text-[15px] font-semibold">{contact.name ?? "Not given"}</dd>
        </div>
        <div>
          <dt className="text-[13px] text-muted">Mobile</dt>
          <dd className="text-[15px] font-semibold">{contact.phone ?? "Not given"}</dd>
        </div>
      </dl>
    );
  }
  return (
    <div className="flex flex-wrap items-center gap-4">
      <button
        type="button"
        disabled={pending}
        onClick={() =>
          start(async () => {
            const result = await revealContact(userId);
            if (result.ok) setContact(result.contact);
            else setError(result.error);
          })
        }
        className="inline-flex h-10 items-center rounded-full border border-line-strong bg-surface px-4 text-[14px] font-semibold hover:border-ink disabled:opacity-50"
      >
        {pending ? "Loading…" : "Show contact details"}
      </button>
      <p className="text-[13px] text-muted">Only when you need to reach them. Each look is recorded in the audit log.</p>
      {error ? (
        <p role="alert" className="text-[14px] font-semibold text-error">
          {error}
        </p>
      ) : null}
    </div>
  );
}
