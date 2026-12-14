/**
 * Help answers and policy pages, shared by the website and the app so both say exactly the same.
 * The binding policy text is Alert Stationers' to write; these never invent it. They state,
 * factually, how this store works and what it keeps, ready to sit under the client's policies.
 */

export interface PolicySection {
  heading: string;
  lines: string[];
}

export interface PolicyDoc {
  title: string;
  heading: string;
  accent: string;
  intro: string;
  sections: PolicySection[];
  pending: string;
}

export const POLICY_DOCS = {
  privacy: {
    title: "Privacy",
    heading: "Your information,",
    accent: "kept to the minimum.",
    intro: "What we keep about you, why, and where. Alert Stationers' full privacy policy will sit alongside this.",
    sections: [
      {
        heading: "What we keep",
        lines: [
          "Your email address, to sign you in.",
          "Your name and mobile number, for your orders and collection updates.",
          "Delivery addresses you give at checkout, for that order.",
          "Your bag and your orders, so you can see them on the website and in the app.",
          "Whether you want marketing, and when you last changed that. It's off unless you switch it on.",
        ],
      },
      {
        heading: "What we never keep",
        lines: [
          "Card details. You pay on the payment provider's secure page; card numbers never reach our servers.",
          "Passwords. You sign in with a code we email you.",
        ],
      },
      {
        heading: "Where it lives",
        lines: [
          "In the store's database, hosted in Ireland (EU), protected so each shopper can only ever see their own information.",
          "In a browser, your sign-in is kept in a secure cookie that page scripts can't read. In the app, it's kept in your phone's secure keystore.",
        ],
      },
      {
        heading: "Your rights",
        lines: [
          "Under South Africa's Protection of Personal Information Act (POPIA) you can ask to see the information held about you, have it corrected, or have it deleted.",
          "You can withdraw marketing consent at any time in Account settings.",
        ],
      },
    ],
    pending: "The store's information officer and how to reach them will be added with the full policy.",
  },
  terms: {
    title: "Terms of use",
    heading: "The terms,",
    accent: "in plain words.",
    intro: "Alert Stationers' terms of use and sale are being finalised. They'll appear here in full, and you'll be told when they change.",
    sections: [
      {
        heading: "What they'll cover",
        lines: [
          "Accounts and signing in.",
          "Prices, specials and how stock is held in your bag.",
          "Payment, delivery and collection.",
          "Returns, refunds and what happens if something sells out.",
        ],
      },
    ],
    pending: "Until the final terms are published, nothing here adds to or changes your rights under South African consumer law.",
  },
  refunds: {
    title: "Returns & refunds",
    heading: "Returns and refunds,",
    accent: "clearly.",
    intro: "Alert Stationers' returns policy is being finalised. What's already true of how this store works:",
    sections: [
      {
        heading: "If something you paid for runs out",
        lines: [
          "You choose: an alternative, waiting for it, or a refund back the way you paid.",
          "Refunds go back automatically through the payment provider. You never have to send proof or chase it.",
        ],
      },
      {
        heading: "Coming with the full policy",
        lines: ["What can be returned, and for how long.", "How returns are handed over.", "How long refunds take to reach you."],
      },
    ],
    pending: "Your rights under the Consumer Protection Act apply whatever the policy says.",
  },
} as const satisfies Record<string, PolicyDoc>;

export type PolicyKey = keyof typeof POLICY_DOCS;
export const POLICY_KEYS = Object.keys(POLICY_DOCS) as PolicyKey[];

export function isPolicyKey(value: string): value is PolicyKey {
  return Object.prototype.hasOwnProperty.call(POLICY_DOCS, value);
}

/** Answers about how the store works. Store contact details and hours come from Alert Stationers. */
export const HELP_QUESTIONS: readonly { q: string; a: string }[] = [
  {
    q: "Is what's in my bag really mine?",
    a: "Yes. Adding something to your bag holds it for 30 minutes, so nobody else can buy those units while you decide. Open your bag and the hold renews if the stock is still there.",
  },
  {
    q: "Do I need an account?",
    a: "Not to browse or fill a bag. You sign in when you check out, so you can track your order, ask for returns and see it on the website and in the app. Your bag comes with you.",
  },
  {
    q: "How do I sign in?",
    a: "Enter your email and we send you a code. No password to remember. If you're new, the same code creates your account, and you stay signed in on that device until you sign out.",
  },
  {
    q: "Is paying safe?",
    a: "You pay on the payment provider's secure page. Your card details never reach our servers, and an order only counts as paid once the provider confirms it to us directly.",
  },
  {
    q: "Where's my order?",
    a: "Account, then Orders. Each order updates by itself the moment something changes: paid, packed, ready or on its way.",
  },
  {
    q: "Something I paid for ran out. What now?",
    a: "Rarely, stock is miscounted. If it happens, you choose: an alternative, waiting for it, or a refund back the way you paid. You never have to chase it.",
  },
];
