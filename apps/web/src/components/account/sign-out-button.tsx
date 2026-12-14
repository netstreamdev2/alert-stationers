"use client";

import { useRouter } from "next/navigation";
import { useTransition } from "react";
import { signOut } from "@/app/actions/account";
import { cn } from "@/lib/cn";

/** Signs out of this browser and goes home. Orders stay in the account; the bag starts fresh. */
export function SignOutButton({ className }: { className?: string }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  return (
    <button
      type="button"
      disabled={pending}
      onClick={() =>
        startTransition(async () => {
          await signOut();
          router.replace("/");
        })
      }
      className={cn("text-[15px] font-semibold text-ink-soft underline-offset-4 hover:text-ink hover:underline disabled:opacity-50", className)}
    >
      {pending ? "Signing out…" : "Sign out"}
    </button>
  );
}
