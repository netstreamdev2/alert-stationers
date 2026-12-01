import { AuthCard } from "@/components/auth-card";
import { signOut } from "../actions";

export default function NotStaffPage() {
  return (
    <AuthCard eyebrow="No access" title="This account isn't a staff account.">
      <p className="text-[15px] text-muted">If you work at Alert Stationers, ask the owner to add you. Then sign in again.</p>
      <form action={signOut} className="mt-6">
        <button className="h-12 w-full rounded-full bg-ink text-[14px] font-semibold text-paper">Sign out</button>
      </form>
    </AuthCard>
  );
}
