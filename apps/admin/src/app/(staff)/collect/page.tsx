import type { Metadata } from "next";
import { Page, PageHeader } from "@/components/form";
import { requireStaff } from "@/lib/staff";
import { Counter } from "./counter";

export const metadata: Metadata = { title: "Collect" };

/** The counter: a customer shows their pass, staff scan or type it and hand the box over. */
export default async function CollectPage() {
  await requireStaff(["order_handler"]);
  return (
    <Page>
      <PageHeader
        eyebrow="Collect"
        title={
          <>
            Customer at the <span className="type-accent text-pink">counter?</span>
          </>
        }
        description="Scan the QR on their order page with the barcode scanner, or type their 8-digit code. Check the name with them, then hand the box over."
      />
      <div className="mt-8">
        <Counter />
      </div>
    </Page>
  );
}
