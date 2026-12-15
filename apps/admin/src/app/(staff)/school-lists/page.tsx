import Link from "next/link";
import { ActionForm } from "@/components/action-form";
import { Empty, Field, Input, Page, PageHeader, Row, Section, Status } from "@/components/form";
import { requireStaff } from "@/lib/staff";
import { staffDb } from "@/lib/supabase/server";
import { createList } from "./actions";

export const metadata = { title: "School lists" };

/** Each school's stationery list by grade: shoppers add a whole list to their bag in one go. */
export default async function SchoolListsPage() {
  await requireStaff(["stock_manager", "content_editor"]);
  const db = await staffDb();
  const { data: lists } = await db.from("school_lists").select("slug, school, grade, position, active, school_list_items(qty)").order("position").order("school");

  return (
    <Page>
      <PageHeader eyebrow="School lists" title={`${lists?.length ?? 0} lists`} description="New lists start hidden. Add the items, then show it in the store." />
      {!lists?.length ? (
        <Empty title="No school lists yet." />
      ) : (
        <ul className="mt-8 divide-y divide-line border-y border-line">
          {lists.map((l) => (
            <li key={l.slug}>
              <Link href={`/school-lists/${l.slug}`} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-4 px-1 py-3 hover:bg-ink/[0.03] sm:grid-cols-[minmax(0,1fr)_8rem_7rem]">
                <span className="min-w-0">
                  <span className="block truncate text-[15px] font-bold">{l.school}</span>
                  <span className="block text-[13px] text-muted">{l.grade}</span>
                </span>
                <span className="text-right text-[14px] tabular-nums text-muted">
                  {l.school_list_items.length} items · {l.school_list_items.reduce((n, i) => n + i.qty, 0)} units
                </span>
                <span className="text-right max-sm:col-span-2 max-sm:text-left">{l.active ? <Status tone="good">Shown</Status> : <Status tone="muted">Hidden</Status>}</span>
              </Link>
            </li>
          ))}
        </ul>
      )}
      <div className="mt-8">
        <Section title="New list">
          <ActionForm action={createList} submitLabel="Create list" pendingLabel="Creating…">
            <Row cols={3}>
              <Field label="School">
                <Input name="school" maxLength={120} required />
              </Field>
              <Field label="Grade" hint="e.g. Grade 4">
                <Input name="grade" maxLength={40} required />
              </Field>
              <Field label="Web address" hint="e.g. oakridge-grade-4">
                <Input name="slug" maxLength={80} pattern="[a-z0-9]+(-[a-z0-9]+)*" required />
              </Field>
            </Row>
          </ActionForm>
        </Section>
      </div>
    </Page>
  );
}
