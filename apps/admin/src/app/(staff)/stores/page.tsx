import Link from "next/link";
import { Empty, linkButtonInk, Page, PageHeader } from "@/components/form";
import { PlusIcon } from "@/components/icons";
import { requireStaff } from "@/lib/staff";
import { listStores } from "@/lib/stores";
import { StoresOverview } from "./stores-overview";

export const metadata = { title: "Stores" };

/** The stores shoppers can collect from, on the map and in a list. */
export default async function StoresPage({ searchParams }: { searchParams: Promise<{ saved?: string }> }) {
  await requireStaff([]);
  const { saved } = await searchParams;
  const stores = await listStores().catch(() => null);
  if (!stores) {
    return (
      <Page wide>
        <PageHeader eyebrow="Stores" title="Where shoppers collect" />
        <Empty title={"The stores didn't load"}>Check the connection and reload the page.</Empty>
      </Page>
    );
  }
  const collecting = stores.filter((s) => s.active && s.collects).length;
  return (
    <Page wide>
      <PageHeader
        eyebrow="Stores"
        title="Where shoppers collect"
        description={
          stores.length === 0
            ? "Add each store shoppers can collect from: its pin on the map, its hours, and how collection works there."
            : `${collecting} of ${stores.length} ${stores.length === 1 ? "store offers" : "stores offer"} collection. Shoppers see the nearest first, with the route and the hours.`
        }
        actions={
          <Link href="/stores/new" className={linkButtonInk}>
            <PlusIcon className="size-4" /> Add a store
          </Link>
        }
      />
      {stores.length === 0 ? (
        <Empty title="No stores yet">Add the first one: search its address, drag the pin to the door, and set its hours.</Empty>
      ) : (
        <StoresOverview stores={stores} justSaved={stores.find((s) => s.code === saved)?.id ?? null} />
      )}
    </Page>
  );
}
