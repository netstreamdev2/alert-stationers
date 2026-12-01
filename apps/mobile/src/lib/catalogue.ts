import type { CategorySlug, PublicCategory, PublicProduct } from "@alert/core/public";
import { useQuery } from "@tanstack/react-query";
import { fetchCatalogue } from "./api";

export function useCatalogue() {
  return useQuery({
    queryKey: ["catalogue", 1],
    queryFn: ({ signal }) => fetchCatalogue(signal),
    select: (data) => ({
      ...data,
      bySlug: new Map(data.products.map((p) => [p.slug, p])),
      byCategory: groupBy(data.products, (p) => p.category),
    }),
  });
}

export type Catalogue = NonNullable<ReturnType<typeof useCatalogue>["data"]>;
export type { CategorySlug, PublicCategory, PublicProduct };

function groupBy<T, K>(items: T[], key: (item: T) => K): Map<K, T[]> {
  const groups = new Map<K, T[]>();
  for (const item of items) {
    const k = key(item);
    const group = groups.get(k);
    if (group) group.push(item);
    else groups.set(k, [item]);
  }
  return groups;
}
