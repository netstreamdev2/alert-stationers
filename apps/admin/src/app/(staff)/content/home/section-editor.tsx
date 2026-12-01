"use client";

import { bannerLayouts, sectionCatalogue, type HomeSection } from "@alert/content";
import { SelectField, Segmented, TextField, Toggle } from "@/components/ui";
import {
  CtaField,
  Group,
  HeadingField,
  ImageField,
  ListField,
  ProductPicker,
  ShapePicker,
  TonePicker,
  optional,
  withField,
  type ErrorFor,
  type ProductOption,
} from "./fields";

export interface EditorOptions {
  products: ProductOption[];
  schoolLists: { slug: string; label: string }[];
  mediaBase: string;
}

const layoutLabels: Record<(typeof bannerLayouts)[number], string> = {
  "image-right": "Image right",
  "image-left": "Image left",
  "image-only": "Image only",
  "text-only": "Words only",
};

/** The form for one section. `set` receives the whole updated section. */
export function SectionEditor({
  section,
  set,
  errorFor,
  options,
}: {
  section: HomeSection;
  set: (section: HomeSection) => void;
  errorFor: ErrorFor;
  options: EditorOptions;
}) {
  const listOptions = options.schoolLists.map((l) => ({ value: l.slug, label: l.label }));

  const body = (() => {
    switch (section.type) {
      case "hero": {
        const s = section;
        const deals = options.products.filter((p) => p.special).map((p) => ({ value: p.slug, label: p.name }));
        return (
          <>
            <Group title="Words">
              <TextField label="Label" value={s.label} max={40} onChange={(label) => set({ ...s, label })} error={errorFor("label")} />
              <ListField
                label="Headline lines"
                items={s.lines}
                min={1}
                max={3}
                make={() => "New line"}
                addLabel="Add a line"
                onChange={(lines) => set({ ...s, lines })}
                render={(text, i, update) => (
                  <TextField label={`Line ${i + 1}`} value={text} max={24} onChange={update} error={errorFor(`lines.${i}`)} />
                )}
              />
              <TextField
                label="Highlighted last line"
                value={s.accent ?? ""}
                max={24}
                onChange={(v) => {
                  const accent = optional(v);
                  set(withField(s, "accent", accent));
                }}
                error={errorFor("accent")}
                hint="Optional. Pink serif italic with a highlighter swipe."
              />
              <TextField label="Intro" value={s.body} max={220} multiline onChange={(body) => set({ ...s, body })} error={errorFor("body")} />
            </Group>
            <Group title="Buttons">
              <CtaField label="Main button" value={s.primary} path="primary" errorFor={errorFor} onChange={(primary) => primary && set({ ...s, primary })} />
              <CtaField
                label="Second button"
                value={s.secondary}
                optionalToggle
                path="secondary"
                errorFor={errorFor}
                onChange={(secondary) => {
                  set(withField(s, "secondary", secondary));
                }}
              />
            </Group>
            <Group title="Side cards">
              <SelectField label="School list on the notebook" value={s.schoolList} options={listOptions} onChange={(schoolList) => set({ ...s, schoolList })} />
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <TextField label="Deal card label" value={s.deal.label} max={24} onChange={(label) => set({ ...s, deal: { ...s.deal, label } })} error={errorFor("deal.label")} />
                <SelectField
                  label="Deal product"
                  value={s.deal.product}
                  options={deals.length ? deals : [{ value: s.deal.product, label: "No timed specials right now" }]}
                  onChange={(product) => set({ ...s, deal: { ...s.deal, product } })}
                  hint="Only products on a timed special, so the countdown is real."
                />
              </div>
              <TextField label="Live stock card heading" value={s.liveStock.title} max={60} onChange={(title) => set({ ...s, liveStock: { ...s.liveStock, title } })} error={errorFor("liveStock.title")} />
              <TextField label="Live stock card text" value={s.liveStock.body} max={180} multiline onChange={(body) => set({ ...s, liveStock: { ...s.liveStock, body } })} error={errorFor("liveStock.body")} />
            </Group>
          </>
        );
      }

      case "aisles":
      case "products": {
        const s = section;
        return (
          <>
            <Group title="Words">
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-[minmax(0,1fr)_minmax(0,1.5fr)]">
                <TextField label="Eyebrow" value={s.eyebrow} max={24} onChange={(eyebrow) => set({ ...s, eyebrow })} error={errorFor("eyebrow")} />
                <TextField label="Title" value={s.title} max={48} onChange={(title) => set({ ...s, title })} error={errorFor("title")} />
              </div>
              <CtaField label="Link beside the title" value={s.link} path="link" errorFor={errorFor} onChange={(link) => link && set({ ...s, link })} />
            </Group>
            {s.type === "products" ? (
              <Group title="Shelf">
                <ProductPicker value={s.products} options={options.products} max={12} onChange={(products) => set({ ...s, products })} error={errorFor("products")} />
              </Group>
            ) : (
              <p className="text-[13px] text-muted">The six aisle tiles come from the catalogue.</p>
            )}
          </>
        );
      }

      case "schoolLists": {
        const s = section;
        return (
          <>
            <Group title="Words">
              <TextField label="Label" value={s.label} max={24} onChange={(label) => set({ ...s, label })} error={errorFor("label")} />
              <HeadingField value={s.heading} path="heading" errorFor={errorFor} onChange={(heading) => set({ ...s, heading })} />
            </Group>
            <Group title="Steps">
              <ListField
                label="Steps"
                items={s.steps}
                min={1}
                max={4}
                make={() => ({ title: "A step", body: "What happens in this step." })}
                addLabel="Add a step"
                onChange={(steps) => set({ ...s, steps })}
                render={(step, i, update) => (
                  <div className="grid grid-cols-1 gap-2">
                    <TextField label={`Step ${i + 1}`} value={step.title} max={40} onChange={(title) => update({ ...step, title })} error={errorFor(`steps.${i}.title`)} />
                    <TextField label="Detail" value={step.body} max={120} onChange={(b) => update({ ...step, body: b })} error={errorFor(`steps.${i}.body`)} />
                  </div>
                )}
              />
            </Group>
            <p className="text-[13px] text-muted">The school list cards come from the catalogue.</p>
          </>
        );
      }

      case "appPromo": {
        const s = section;
        return (
          <>
            <Group title="Words">
              <TextField label="Label" value={s.label} max={40} onChange={(label) => set({ ...s, label })} error={errorFor("label")} />
              <HeadingField value={s.heading} path="heading" errorFor={errorFor} onChange={(heading) => set({ ...s, heading })} />
              <TextField label="Intro" value={s.body} max={260} multiline onChange={(b) => set({ ...s, body: b })} error={errorFor("body")} />
              <ListField
                label="Ticked benefits"
                items={s.benefits}
                min={0}
                max={5}
                make={() => "A benefit"}
                addLabel="Add a benefit"
                onChange={(benefits) => set({ ...s, benefits })}
                render={(text, i, update) => <TextField label={`Benefit ${i + 1}`} value={text} max={60} onChange={update} error={errorFor(`benefits.${i}`)} />}
              />
            </Group>
            <Group title="Button and demo">
              <CtaField label="Button" value={s.primary} path="primary" errorFor={errorFor} onChange={(primary) => primary && set({ ...s, primary })} />
              <TextField
                label="Note beside the button"
                value={s.note ?? ""}
                max={80}
                onChange={(v) => {
                  const note = optional(v);
                  set(withField(s, "note", note));
                }}
                error={errorFor("note")}
                hint="Optional."
              />
              <SelectField label="School list in the scanning demo" value={s.schoolList} options={listOptions} onChange={(schoolList) => set({ ...s, schoolList })} />
            </Group>
          </>
        );
      }

      case "banner": {
        const s = section;
        return (
          <>
            <Group title="Look">
              <Segmented
                label="Layout"
                value={s.layout}
                options={bannerLayouts.map((value) => ({ value, label: layoutLabels[value] }))}
                onChange={(layout) => set({ ...s, layout })}
              />
              {s.layout !== "image-only" ? <TonePicker value={s.tone} onChange={(tone) => set({ ...s, tone })} /> : null}
              <ShapePicker value={s.shape} tone={s.tone} onChange={(shape) => set({ ...s, shape })} />
            </Group>
            {s.layout !== "text-only" ? (
              <Group title="Image">
                <ImageField
                  value={s.image}
                  mediaBase={options.mediaBase}
                  path="image"
                  errorFor={errorFor}
                  onChange={(image) => {
                    set(withField(s, "image", image));
                  }}
                />
              </Group>
            ) : null}
            <Group title={s.layout === "image-only" ? "For screen readers and the link" : "Words"}>
              {s.layout !== "image-only" ? (
                <TextField
                  label="Eyebrow"
                  value={s.eyebrow ?? ""}
                  max={24}
                  onChange={(v) => {
                    const eyebrow = optional(v);
                    set(withField(s, "eyebrow", eyebrow));
                  }}
                  error={errorFor("eyebrow")}
                  hint="Optional."
                />
              ) : null}
              <HeadingField value={s.heading} max={60} path="heading" errorFor={errorFor} onChange={(heading) => set({ ...s, heading })} />
              {s.layout !== "image-only" ? (
                <TextField
                  label="Text"
                  value={s.body ?? ""}
                  max={200}
                  multiline
                  onChange={(v) => {
                    const b = optional(v);
                    set(withField(s, "body", b));
                  }}
                  error={errorFor("body")}
                  hint="Optional."
                />
              ) : null}
              <CtaField
                label={s.layout === "image-only" ? "Where the banner goes" : "Button"}
                value={s.cta}
                optionalToggle={s.layout !== "image-only"}
                path="cta"
                errorFor={errorFor}
                onChange={(cta) => {
                  set(withField(s, "cta", cta));
                }}
              />
              {s.layout === "image-only" && !s.cta ? (
                <button type="button" className="text-[13px] font-semibold text-pink underline" onClick={() => set({ ...s, cta: { label: "Shop now", href: "/shop" } })}>
                  Add a link
                </button>
              ) : null}
            </Group>
          </>
        );
      }

      case "text": {
        const s = section;
        return (
          <>
            <Group title="Look">
              <TonePicker value={s.tone} onChange={(tone) => set({ ...s, tone })} />
              <ShapePicker value={s.shape} tone={s.tone} onChange={(shape) => set({ ...s, shape })} />
            </Group>
            <Group title="Words">
              <TextField
                label="Eyebrow"
                value={s.eyebrow ?? ""}
                max={24}
                onChange={(v) => {
                  const eyebrow = optional(v);
                  set(withField(s, "eyebrow", eyebrow));
                }}
                error={errorFor("eyebrow")}
                hint="Optional."
              />
              <HeadingField value={s.heading} path="heading" errorFor={errorFor} onChange={(heading) => set({ ...s, heading })} />
              <ListField
                label="Paragraphs"
                items={s.paragraphs}
                min={1}
                max={4}
                make={() => "A new paragraph."}
                addLabel="Add a paragraph"
                onChange={(paragraphs) => set({ ...s, paragraphs })}
                render={(text, i, update) => (
                  <TextField label={`Paragraph ${i + 1}`} value={text} max={600} multiline onChange={update} error={errorFor(`paragraphs.${i}`)} />
                )}
              />
              <CtaField
                label="Button"
                value={s.cta}
                optionalToggle
                path="cta"
                errorFor={errorFor}
                onChange={(cta) => {
                  set(withField(s, "cta", cta));
                }}
              />
            </Group>
          </>
        );
      }
    }
  })();

  return (
    <div className="space-y-6">
      <div className="flex items-start justify-between gap-4">
        <div>
          <p className="eyebrow text-pink">{sectionCatalogue[section.type].label}</p>
          <p className="mt-1 text-[13px] text-muted">{sectionCatalogue[section.type].hint}</p>
        </div>
        <div className="shrink-0">
          <Toggle label="Show on the store" checked={!section.hidden} onChange={(shown) => set({ ...section, hidden: !shown })} />
        </div>
      </div>
      {body}
    </div>
  );
}
