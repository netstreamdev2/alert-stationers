import type { ProductsSection } from "@alert/content";
import { ProductCard } from "@/components/product/product-card";
import { SectionHeading } from "@/components/ui";
import { getCatalogue } from "@/lib/catalogue";

/** A shelf of products staff picked. Products that no longer exist are skipped; an empty shelf shows nothing. */
export async function ProductSection({ section }: { section: ProductsSection }) {
  const products = (await getCatalogue()).findProducts(section.products);
  if (products.length === 0) return null;
  const titleId = `${section.id}-title`;
  return (
    <section aria-labelledby={titleId} className="reveal shell mt-16 lg:mt-24">
      <SectionHeading id={titleId} eyebrow={section.eyebrow} title={section.title} href={section.link.href} linkLabel={section.link.label} />
      <ul className="mt-6 grid grid-cols-2 gap-x-3 gap-y-8 sm:gap-x-4 lg:grid-cols-4">
        {products.map((product) => (
          <li key={product.slug}>
            <ProductCard product={product} />
          </li>
        ))}
      </ul>
    </section>
  );
}
