import { cacheLife } from "next/cache";
import Link from "next/link";
import { ShieldCheckIcon } from "@/components/icons";
import { getCatalogue } from "@/lib/catalogue";
import { PencilMascot } from "./mascot";
import { aisleLinks, type NavLink } from "./nav-links";

/** Only pages that exist. Add a link here when its page ships, never before. */
const columns = (shop: NavLink[]): { title: string; links: NavLink[] }[] => [
  { title: "Shop", links: shop },
  {
    title: "Your account",
    links: [
      { href: "/account", label: "Account" },
      { href: "/account/orders", label: "Track an order" },
      { href: "/bag", label: "Your bag" },
      { href: "/account/settings", label: "Settings" },
    ],
  },
  {
    title: "Help",
    links: [
      { href: "/account/help", label: "Help & support" },
      { href: "/legal/refunds", label: "Returns & refunds" },
      { href: "/legal/privacy", label: "Privacy" },
      { href: "/legal/terms", label: "Terms of use" },
    ],
  },
];

async function CopyrightYear() {
  "use cache";
  cacheLife("days");
  return <>{new Date().getFullYear()}</>;
}

export async function SiteFooter() {
  const shopLinks = aisleLinks((await getCatalogue()).categories);
  return (
    // The surface runs behind the awning too, so its scallops hang over the shop, not the page.
    <footer className="group relative mt-24 bg-surface lg:mt-32">
      <div aria-hidden="true" className="awning h-11 bg-brand sm:h-12" />

      <div className="shell grid grid-cols-1 gap-10 py-10 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.35fr)] lg:gap-16 lg:py-12">
        <div className="flex items-center gap-5">
          <PencilMascot name="footer-mascot" className="-my-4 h-36 w-auto shrink-0 sm:h-44" />
          <div className="min-w-0">
            <Link href="/" aria-label="Alert Stationers, home" className="type-display block whitespace-nowrap text-[length:clamp(1.125rem,6.6vw,1.75rem)] sm:text-[length:clamp(1.75rem,3.2vw,2.5rem)] font-extrabold italic leading-none tracking-tight">
              <span className="text-pink">Alert</span> <span className="text-ink">Stationers</span>
            </Link>
            <p className="mt-3 max-w-[36ch] text-[15px] leading-snug text-ink-soft">
              From the first day of school to the last page of the year, there&rsquo;s a little something for every desk.
            </p>
          </div>
        </div>

        <div className="grid grid-cols-2 gap-x-6 gap-y-8 sm:grid-cols-3">
          {columns(shopLinks).map((column) => (
            <nav key={column.title} aria-label={column.title}>
              <p className="text-[13px] font-bold text-pink">{column.title}</p>
              <ul className="mt-3 space-y-1.5">
                {column.links.map((link) => (
                  <li key={link.href}>
                    <Link href={link.href} className="text-[14px] font-medium text-ink transition-colors hover:text-pink">
                      {link.label}
                    </Link>
                  </li>
                ))}
              </ul>
            </nav>
          ))}
        </div>
      </div>

      <div className="border-t border-line">
        <div className="shell flex flex-col gap-2 py-4 text-[13px] text-muted sm:flex-row sm:items-center sm:justify-between">
          <p>
            © <CopyrightYear /> Alert Stationers. Prices in rand, VAT included.
          </p>
          <p className="flex items-center gap-2 font-semibold text-ink">
            <ShieldCheckIcon className="size-4 text-success" />
            Payments secured by PayFast
          </p>
        </div>
      </div>
    </footer>
  );
}
