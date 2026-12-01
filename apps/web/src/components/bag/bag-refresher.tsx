"use client";

import { useEffect, useState } from "react";
import { refreshBag } from "@/app/actions/bag";

/**
 * Opening the bag re-checks it: lapsed holds are renewed if the stock is still there, and the
 * shopper hears plainly about anything that sold in the meantime.
 */
export function BagRefresher() {
  const [messages, setMessages] = useState<string[]>([]);

  useEffect(() => {
    let live = true;
    void refreshBag().then((result) => {
      if (live && result.messages.length > 0) setMessages(result.messages);
    });
    return () => {
      live = false;
    };
  }, []);

  if (messages.length === 0) return null;
  return (
    <div role="status" className="mt-6 rounded-2xl border border-warning/40 bg-surface p-4 text-[15px]">
      <p className="font-semibold">We&rsquo;ve updated your bag</p>
      <ul className="mt-1 space-y-1 text-ink-soft">
        {messages.map((message) => (
          <li key={message}>{message}</li>
        ))}
      </ul>
    </div>
  );
}
