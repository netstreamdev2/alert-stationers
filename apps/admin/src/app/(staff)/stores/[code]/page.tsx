import { notFound } from "next/navigation";
import { Page, PageHeader } from "@/components/form";
import { requireStaff } from "@/lib/staff";
import { getStore } from "@/lib/stores";
import { StoreEditor } from "../store-editor";

export async function generateMetadata({ params }: { params: Promise<{ code: string }> }) {
  const { code } = await params;
  return { title: `Store ${code}` };
}

export default async function StorePage({ params }: { params: Promise<{ code: string }> }) {
  await requireStaff([]);
  const { code } = await params;
  const store = await getStore(decodeURIComponent(code));
  if (!store) notFound();
  return (
    <Page wide>
      <PageHeader
        eyebrow="Stores"
        title={store.name}
        description={`Store code ${store.code}. Changes reach shoppers as soon as they're saved.`}
      />
      {/* Keyed so a save that renames the code starts the editor fresh from the saved store. */}
      <StoreEditor key={store.updatedAt} store={store} />
    </Page>
  );
}
