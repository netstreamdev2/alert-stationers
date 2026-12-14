import type { ReactNode } from "react";
import { AccountShell } from "@/components/account/account-shell";

/** Every account page sits in the account frame. Each page checks sign-in itself. */
export default function AccountLayout({ children }: { children: ReactNode }) {
  return <AccountShell>{children}</AccountShell>;
}
