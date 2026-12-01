import Link from "next/link";
import { AuthCard } from "@/components/auth-card";

export default function NotAllowedPage() {
  return (
    <AuthCard eyebrow="No access" title="Your role can't open that page.">
      <p className="text-[15px] text-muted">Ask the owner if you need it.</p>
      <Link href="/" className="mt-6 inline-flex h-12 w-full items-center justify-center rounded-full bg-ink text-[14px] font-semibold text-paper">
        Back to the admin
      </Link>
    </AuthCard>
  );
}
