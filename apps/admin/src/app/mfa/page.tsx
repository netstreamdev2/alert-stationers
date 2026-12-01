import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { AuthCard } from "@/components/auth-card";
import { staffDb } from "@/lib/supabase/server";
import { MfaForm } from "./mfa-form";

export const metadata: Metadata = { title: "Two-step check" };

export default async function MfaPage() {
  const db = await staffDb();
  const {
    data: { user },
  } = await db.auth.getUser();
  if (!user) redirect("/sign-in");

  const { data: aal } = await db.auth.mfa.getAuthenticatorAssuranceLevel();
  if (aal?.currentLevel === "aal2") redirect("/");

  const { data: factors } = await db.auth.mfa.listFactors();
  const verified = factors?.totp.find((f) => f.status === "verified");

  return (
    <AuthCard
      eyebrow="Two-step check"
      title={
        verified ? (
          <>
            Enter your <span className="type-accent text-pink">authenticator</span> code.
          </>
        ) : (
          <>
            Set up your <span className="type-accent text-pink">authenticator.</span>
          </>
        )
      }
    >
      <MfaForm factorId={verified?.id ?? null} />
    </AuthCard>
  );
}
