/**
 * The home page as it shipped before the CMS: what the store shows until something is published,
 * and if a published body ever fails to parse. Word for word the original hard-coded page.
 */
import type { BannerSection, HomeDocument, HomeSectionType, TextSection } from "./home";

export const defaultHome: HomeDocument = {
  sections: [
    {
      id: "hero",
      type: "hero",
      hidden: false,
      label: "Back to school 2027",
      lines: ["Your whole", "school list."],
      accent: "One tap.",
      body: "Pick your school and grade, and the whole list lands in your bag at today’s prices, checked against live stock.",
      primary: { label: "Find your school list", href: "/school-lists" },
      secondary: { label: "Shop everything", href: "/shop" },
      schoolList: "protea-heights-grade-4",
      deal: { label: "Planner deal", product: "planner-2027-a5" },
      liveStock: {
        title: "What you see is on the shelf.",
        body: "Stock updates the moment something sells, so what’s in your bag is really there.",
      },
    },
    {
      id: "aisles",
      type: "aisles",
      hidden: false,
      eyebrow: "Browse",
      title: "Shop by aisle",
      link: { label: "All aisles", href: "/shop" },
    },
    {
      id: "specials",
      type: "products",
      hidden: false,
      eyebrow: "Deals",
      title: "On special",
      link: { label: "All specials", href: "/specials" },
      products: ["planner-2027-a5", "backpack-25l", "acrylic-paint-12", "printing-paper-a4-80"],
    },
    {
      id: "school-lists",
      type: "schoolLists",
      hidden: false,
      label: "School lists",
      heading: { text: "Every item on the list.", accent: "Sorted." },
      steps: [
        { title: "Find your school", body: "Search for your school, or pick it from the list." },
        { title: "Choose the grade", body: "See every item and quantity the school asks for." },
        { title: "Add it all in one tap", body: "Then swap brands or remove what you already have." },
      ],
    },
    {
      id: "favourites",
      type: "products",
      hidden: false,
      eyebrow: "Desk favourites",
      title: "Fresh on the shelf",
      link: { label: "Shop everything", href: "/shop" },
      products: [
        "gel-pens-6",
        "fineliners-10",
        "fountain-pen-steel",
        "mechanical-pencil-05",
        "notebook-a5-dotted",
        "exercise-book-a4-72",
        "whiteboard-markers-4",
        "sticky-notes-76-4",
      ],
    },
    {
      id: "app",
      type: "appPromo",
      hidden: false,
      label: "The Alert Stationers app",
      heading: { text: "Snap the list.", accent: "We’ll pack the bag." },
      body: "Point your camera at your school’s printed stationery list. The app reads every line, matches it to what’s on our shelves right now, and fills your bag in seconds.",
      benefits: ["Reads printed and photographed lists", "Matches every line to live stock", "Swap brands or skip what you already have"],
      primary: { label: "Try the app in your browser", href: "/app" },
      note: "Coming soon to iPhone and Android.",
      schoolList: "protea-heights-grade-4",
    },
  ],
};

/** Starting content for a section an editor adds. Ids are made unique by the caller. */
export const newSectionTemplates: Partial<Record<HomeSectionType, () => Omit<BannerSection | TextSection, "id">>> = {
  banner: () => ({
    type: "banner",
    hidden: false,
    tone: "blush",
    shape: "card",
    layout: "text-only",
    eyebrow: "New",
    heading: { text: "Your headline here" },
    body: "A sentence or two about what's on offer.",
    cta: { label: "Shop now", href: "/shop" },
  }),
  text: () => ({
    type: "text",
    hidden: false,
    tone: "paper",
    shape: "card",
    heading: { text: "A heading" },
    paragraphs: ["Write a short paragraph here."],
  }),
};
