import { formatRand } from "@alert/core/money";
import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { AccountHeader, AccountLoading, ComingSoon } from "@/components/account/account-page";
import { Label } from "@/components/ui";
import { currentAccount } from "@/lib/account";

export const metadata: Metadata = { title: "Refunds & credits", robots: { index: false, follow: false } };

export default function CreditsPage() {
  return (
    <div>
      <AccountHeader title="Refunds," accent="tracked to the cent." eyebrow="Money back" short="Refunds & credits" />
      <Suspense fallback={<AccountLoading />}>
        <Credits />
      </Suspense>
    </div>
  );
}

async function Credits() {
  if (!(await currentAccount())) redirect("/sign-in?next=/account/credits");
  return (
    <>
      <div className="mt-8 border-t border-ink/10 pt-6">
        <Label>Store credit</Label>
        <p className="type-display mt-2 text-[2.5rem] font-extrabold tabular-nums">{formatRand(0)}</p>
        <p className="text-[14px] text-muted">No refunds or credits yet.</p>
      </div>
      <ComingSoon
        title="Every refund, start to finish"
        points={[
          "If something you paid for runs out before we pack it, you choose: an alternative, waiting for it, or a refund back the way you paid.",
          "Refunds go back automatically through the same payment provider. No forms, no emailing proof.",
          "A clear history of every refund and credit, linked to its order.",
        ]}
      />
    </>
  );
}
