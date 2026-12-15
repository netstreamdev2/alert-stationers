import Link from "next/link";
import { Page, PageHeader, Section } from "@/components/form";
import { requireStaff } from "@/lib/staff";

export const metadata = { title: "Import" };

/** Bulk import from Excel: decided (no Sage), not built yet. Says so plainly, and what to use meanwhile. */
export default async function ImportPage() {
  await requireStaff(["stock_manager"]);
  return (
    <Page>
      <PageHeader eyebrow="Import" title="Excel import is coming next" description="You'll download our template, fill in products, prices and stock, and upload it. Every row is checked and shown to you before anything changes." />
      <div className="mt-6">
        <Section title="Meanwhile">
          <p className="text-[14px]">
            Add products one at a time on{" "}
            <Link href="/products/new" className="font-semibold underline underline-offset-4">
              New product
            </Link>
            , and record deliveries on each item&apos;s{" "}
            <Link href="/stock" className="font-semibold underline underline-offset-4">
              Stock
            </Link>{" "}
            page.
          </p>
        </Section>
      </div>
    </Page>
  );
}
