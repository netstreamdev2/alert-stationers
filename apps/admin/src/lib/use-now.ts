"use client";

import { useSyncExternalStore } from "react";

const MINUTE = 60_000;

function subscribe(onChange: () => void) {
  const t = setInterval(onChange, MINUTE);
  return () => clearInterval(t);
}
// Rounded to the minute, so the snapshot stays the same between renders in the same minute.
const snapshot = () => Math.floor(Date.now() / MINUTE) * MINUTE;
const serverSnapshot = () => null;

/** The time now, to the minute, in the browser only (null on the server), so server and first render agree. */
export function useNow(): number | null {
  return useSyncExternalStore(subscribe, snapshot, serverSnapshot);
}
