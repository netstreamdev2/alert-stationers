import { Select } from "@/components/form";

export type Aisles = { slug: string; name: string; subcategories: { slug: string; name: string }[] }[];

/** Where a product sits in the shop: an aisle and its shelf, as one choice. */
export function AisleSelect({ aisles, defaultValue }: { aisles: Aisles; defaultValue?: string }) {
  return (
    <Select name="aisle" defaultValue={defaultValue ?? ""} required>
      <option value="" disabled>
        Choose…
      </option>
      {aisles.map((a) => (
        <optgroup key={a.slug} label={a.name}>
          {a.subcategories.map((s) => (
            <option key={s.slug} value={`${a.slug}/${s.slug}`}>
              {a.name} › {s.name}
            </option>
          ))}
        </optgroup>
      ))}
    </Select>
  );
}
