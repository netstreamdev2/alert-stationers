/** The account area's pages, in menu order: the desktop sidebar and the overview's menu share them. */
export interface AccountSection {
  href: string;
  label: string;
  detail: string;
}

export const ACCOUNT_GROUPS: readonly { title: string; links: readonly AccountSection[] }[] = [
  {
    title: "Shopping",
    links: [
      { href: "/account/alerts", label: "Alerts", detail: "Order updates, and anything that needs you" },
      { href: "/account/orders", label: "Orders", detail: "Track every order" },
      { href: "/account/returns", label: "Returns", detail: "Send something back" },
      { href: "/account/invoices", label: "Invoices", detail: "Proof of purchase for every order" },
      { href: "/account/credits", label: "Wallet", detail: "Money from swapped items, and taking it out" },
    ],
  },
  {
    title: "You",
    links: [
      { href: "/account/settings", label: "Account settings", detail: "Name, mobile, marketing, sign-in" },
      { href: "/account/addresses", label: "Address book", detail: "Delivery addresses" },
    ],
  },
  {
    title: "Help",
    links: [
      { href: "/account/help", label: "Help & support", detail: "Answers, and how to reach the store" },
      { href: "/legal/privacy", label: "Privacy", detail: "What we keep, and your rights" },
      { href: "/legal/terms", label: "Terms of use", detail: "The terms, in plain words" },
      { href: "/legal/refunds", label: "Returns & refunds policy", detail: "How returns and refunds work" },
    ],
  },
];

