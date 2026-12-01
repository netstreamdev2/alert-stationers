import type { Metadata } from "next";
import { AuthCard } from "@/components/auth-card";
import { SignInForm } from "./sign-in-form";

export const metadata: Metadata = { title: "Sign in" };

export default function SignInPage() {
  return (
    <AuthCard
      eyebrow="Staff only"
      title={
        <>
          Sign in to the <span className="type-accent text-pink">admin.</span>
        </>
      }
    >
      <SignInForm />
    </AuthCard>
  );
}
