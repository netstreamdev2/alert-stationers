import { Page, PageHeader } from "@/components/form";
import { requireStaff } from "@/lib/staff";
import { StoreEditor } from "../store-editor";

export const metadata = { title: "Add a store" };

export default async function NewStorePage() {
  await requireStaff([]);
  return (
    <Page wide>
      <PageHeader
        eyebrow="Stores"
        title="Add a store"
        description="Find it on the map, then fill in its details. Shoppers see it once collection is on and it's saved."
      />
      <StoreEditor store={null} />
    </Page>
  );
}
