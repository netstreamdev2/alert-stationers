import { formatDateTimeSA, formatShortDateSA } from "@alert/core/time";
import { ActionForm } from "@/components/action-form";
import { Checkbox, Field, Input, Page, PageHeader, Row, Section, Select, Status } from "@/components/form";
import { ROLE_NAMES, type StaffRole } from "@/lib/admin";
import { requireStaff } from "@/lib/staff";
import { staffDb } from "@/lib/supabase/server";
import { addStaff, removeFromHandheld, updateStaff } from "./actions";

export const metadata = { title: "Staff" };

const ROLE_HELP: Record<StaffRole, string> = {
  owner: "Everything, including staff, customers, settings and the audit log.",
  order_handler: "Orders, payments and stock levels.",
  stock_manager: "Products, prices, stock, suppliers and school lists.",
  content_editor: "The home page, banners and school lists.",
};

function RoleSelect({ defaultValue, disabled }: { defaultValue?: StaffRole; disabled?: boolean }) {
  return (
    <Select name="role" defaultValue={defaultValue ?? "order_handler"} disabled={disabled} required>
      {(Object.keys(ROLE_NAMES) as StaffRole[]).map((r) => (
        <option key={r} value={r}>
          {ROLE_NAMES[r]}
        </option>
      ))}
    </Select>
  );
}

/** Who works in the admin, what each may do, and whether they've set up their authenticator. */
export default async function StaffPage() {
  const me = await requireStaff([]);
  const db = await staffDb();
  const [{ data: staff }, { data: handhelds }] = await Promise.all([
    db.rpc("admin_staff"),
    db.from("handheld_people").select("id, user_id, device_name, opened_at").is("removed_at", null).order("opened_at", { ascending: false }),
  ]);
  const people = (staff ?? []).sort((a, b) => Number(b.active) - Number(a.active) || a.display_name.localeCompare(b.display_name));

  return (
    <Page>
      <PageHeader
        eyebrow="Staff"
        title={`${people.filter((p) => p.active).length} with access`}
        description="Everyone signs in with an emailed code and an authenticator app. What they can do depends on their role, and the database checks it on every change."
      />

      <dl className="mt-8 grid grid-cols-1 gap-x-8 gap-y-3 border-y border-line py-5 sm:grid-cols-2">
        {(Object.keys(ROLE_HELP) as StaffRole[]).map((r) => (
          <div key={r}>
            <dt className="text-[14px] font-bold">{ROLE_NAMES[r]}</dt>
            <dd className="text-[13px] text-muted">{ROLE_HELP[r]}</dd>
          </div>
        ))}
      </dl>

      <div className="mt-6">
        {people.map((p) => {
          const self = p.user_id === me.userId;
          const on = (handhelds ?? []).filter((h) => h.user_id === p.user_id);
          return (
            <Section
              key={p.user_id}
              title={p.display_name + (self ? " (you)" : "")}
              description={
                <span className="block space-y-1">
                  <span className="block break-all">{p.email}</span>
                  <span className="block">
                    {p.active ? <Status tone="good">Active</Status> : <Status tone="muted">Switched off</Status>}{" "}
                    {p.has_authenticator ? null : <Status tone="warn">· No authenticator yet</Status>}
                  </span>
                  <span className="block">
                    Added {formatShortDateSA(p.created_at)}
                    {p.last_sign_in_at ? ` · last in ${formatDateTimeSA(p.last_sign_in_at)}` : " · never signed in"}
                  </span>
                </span>
              }
            >
              <ActionForm action={updateStaff} submitLabel="Save" variant="outline">
                <input type="hidden" name="user_id" value={p.user_id} />
                <Row>
                  <Field label="Name">
                    <Input name="display_name" defaultValue={p.display_name} maxLength={60} required />
                  </Field>
                  <Field label="Role" hint={self ? "You can't change your own role." : undefined}>
                    <RoleSelect defaultValue={p.role} disabled={self} />
                  </Field>
                </Row>
                {self ? null : (
                  <div className="mt-4">
                    <Checkbox name="active" defaultChecked={p.active} label="Can sign in to the admin" hint="Untick to switch off their access straight away. Their history stays." />
                  </div>
                )}
              </ActionForm>
              {on.length > 0 ? (
                <div className="mt-6 border-t border-line pt-4">
                  <p className="text-[14px] font-bold">Handhelds</p>
                  <p className="text-[13px] text-muted">
                    They pick with just a PIN here. Taking them off deletes it and signs them out of that handheld.
                  </p>
                  <ul className="mt-2 divide-y divide-line">
                    {on.map((h) => (
                      <li key={h.id} className="flex flex-wrap items-center justify-between gap-x-6 gap-y-2 py-3">
                        <span>
                          <span className="block text-[14px] font-semibold">{h.device_name}</span>
                          <span className="block text-[13px] text-muted">Last opened {formatDateTimeSA(h.opened_at)}</span>
                        </span>
                        <ActionForm
                          action={removeFromHandheld}
                          submitLabel="Take off"
                          pendingLabel="Taking off…"
                          variant="danger"
                          footerClassName="mt-0"
                        >
                          <input type="hidden" name="id" value={h.id} />
                        </ActionForm>
                      </li>
                    ))}
                  </ul>
                </div>
              ) : null}
            </Section>
          );
        })}

        <Section title="Add someone" description="They sign in on the store once with their work email (that makes their account), then you add them here.">
          <ActionForm action={addStaff} submitLabel="Add to staff" pendingLabel="Adding…">
            <Row>
              <Field label="Their email">
                <Input name="email" type="email" autoComplete="off" maxLength={254} required />
              </Field>
              <Field label="Name staff will see">
                <Input name="display_name" maxLength={60} required />
              </Field>
            </Row>
            <div className="mt-4 max-w-xs">
              <Field label="Role">
                <RoleSelect />
              </Field>
            </div>
          </ActionForm>
        </Section>
      </div>
    </Page>
  );
}
