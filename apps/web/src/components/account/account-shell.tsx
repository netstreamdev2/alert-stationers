import { Suspense, type ReactNode } from "react";
import { Ambient } from "@/components/ui";
import { AccountNav, AccountNavList } from "./account-nav";

/**
 * The account area's frame, also used by order pages. Wide screens: the sidebar list with the page
 * beside it, like a chat app on a computer. Phones: the overview is the list, and each section opens
 * full screen with a back bar (the store's search row and aisle chips hide there, see globals.css).
 */
export function AccountShell({ children }: { children: ReactNode }) {
  return (
    <div data-area="account" className="relative isolate">
      <Ambient />
      <div className="shell grid grid-cols-1 gap-10 lg:grid-cols-[17rem_minmax(0,1fr)] lg:gap-12 lg:pt-4">
        <aside className="hidden border-r border-ink/10 pb-16 pr-8 lg:block lg:pt-14">
          <div className="lg:sticky lg:top-28">
            {/* On order pages the URL isn't known while prerendering, so the highlight comes after. */}
            <Suspense fallback={<AccountNavList pathname="" />}>
              <AccountNav />
            </Suspense>
          </div>
        </aside>
        <div className="min-w-0">{children}</div>
      </div>
    </div>
  );
}
