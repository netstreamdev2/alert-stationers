import type { HomeDocument, HomeSection } from "@alert/content";
import { Aisles } from "./aisles";
import { AppPromo } from "./app-promo";
import { Banner, TextBlock } from "./banner";
import { Hero } from "./hero";
import { ProductSection } from "./product-section";
import { SchoolListsSection } from "./school-lists";

function Section({ section }: { section: HomeSection }) {
  switch (section.type) {
    case "hero":
      return <Hero section={section} />;
    case "aisles":
      return <Aisles section={section} />;
    case "products":
      return <ProductSection section={section} />;
    case "schoolLists":
      return <SchoolListsSection section={section} />;
    case "appPromo":
      return <AppPromo section={section} />;
    case "banner":
      return <Banner section={section} />;
    case "text":
      return <TextBlock section={section} />;
  }
}

/** The home page, in the order and with the content staff published. */
export function HomeSections({ doc }: { doc: HomeDocument }) {
  return (
    <>
      {doc.sections
        .filter((section) => !section.hidden)
        .map((section) => (
          <Section key={section.id} section={section} />
        ))}
    </>
  );
}
