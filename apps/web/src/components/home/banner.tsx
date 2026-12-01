import type { BannerSection, Heading, TextSection } from "@alert/content";
import Image from "next/image";
import Link from "next/link";
import { ArrowRightIcon } from "@/components/icons";
import { ButtonLink, Label } from "@/components/ui";
import { cn } from "@/lib/cn";
import { focalPosition, mediaUrl } from "@/lib/media";
import { shapeClasses, toneClasses } from "./tones";

function SectionTitle({ id, heading, accentClass, className }: { id: string; heading: Heading; accentClass: string; className?: string }) {
  return (
    <h2 id={id} className={cn("type-display font-extrabold leading-[0.98]", className)}>
      {heading.text}
      {heading.accent ? (
        <>
          {" "}
          <span className={cn("type-accent", accentClass)}>{heading.accent}</span>
        </>
      ) : null}
    </h2>
  );
}

/** A staff-made banner: brand tone, a shape from the library, and an optional image. */
export function Banner({ section }: { section: BannerSection }) {
  const tone = toneClasses[section.tone];
  const titleId = `${section.id}-title`;
  const image = section.image;

  if (section.layout === "image-only" && image && section.cta) {
    return (
      <section aria-labelledby={titleId} className="reveal shell mt-16 lg:mt-24">
        <h2 id={titleId} className="sr-only">
          {section.heading.text}
          {section.heading.accent ? ` ${section.heading.accent}` : ""}
        </h2>
        <Link
          href={section.cta.href}
          aria-label={section.cta.label}
          className={cn("group relative block aspect-[4/3] overflow-hidden sm:aspect-[21/8]", shapeClasses[section.shape])}
        >
          <Image
            src={mediaUrl(image.path)}
            alt={image.alt}
            fill
            sizes="(min-width: 82.5rem) 82.5rem, 100vw"
            className="object-cover transition-transform duration-700 ease-glide group-hover:scale-[1.02]"
            style={{ objectPosition: focalPosition(image.focalX, image.focalY) }}
          />
        </Link>
      </section>
    );
  }

  const withImage = image && (section.layout === "image-left" || section.layout === "image-right");
  return (
    <section aria-labelledby={titleId} className="reveal shell mt-16 lg:mt-24">
      <div className={cn("relative isolate overflow-hidden", tone.surface, shapeClasses[section.shape])}>
        <span
          aria-hidden="true"
          className={cn("absolute inset-0 -z-10 [mask-image:linear-gradient(to_bottom,black,transparent_85%)]", tone.texture)}
        />
        <div className={cn("grid grid-cols-1", withImage && "md:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]")}>
          <div
            className={cn(
              "flex flex-col justify-center p-6 sm:p-10 lg:p-14",
              withImage && section.layout === "image-left" && "md:order-2",
            )}
          >
            {section.eyebrow ? <Label tone={tone.label}>{section.eyebrow}</Label> : null}
            <SectionTitle
              id={titleId}
              heading={section.heading}
              accentClass={tone.accent}
              className="mt-3 max-w-[18ch] text-[length:clamp(2rem,4.5vw,3.25rem)]"
            />
            {section.body ? <p className={cn("mt-4 max-w-[46ch] text-[17px] leading-relaxed", tone.muted)}>{section.body}</p> : null}
            {section.cta ? (
              <ButtonLink href={section.cta.href} variant={tone.button} className="mt-7 self-start">
                {section.cta.label}
                <ArrowRightIcon className="size-[18px]" />
              </ButtonLink>
            ) : null}
          </div>
          {withImage ? (
            <div className="relative min-h-[16rem] sm:min-h-[20rem]">
              <Image
                src={mediaUrl(image.path)}
                alt={image.alt}
                fill
                sizes="(min-width: 48rem) 41rem, 100vw"
                className="object-cover"
                style={{ objectPosition: focalPosition(image.focalX, image.focalY) }}
              />
            </div>
          ) : null}
        </div>
      </div>
    </section>
  );
}

/** A heading and a few paragraphs, in a brand tone and shape. */
export function TextBlock({ section }: { section: TextSection }) {
  const tone = toneClasses[section.tone];
  const titleId = `${section.id}-title`;
  return (
    <section aria-labelledby={titleId} className="reveal shell mt-16 lg:mt-24">
      <div className={cn("relative isolate overflow-hidden p-6 sm:p-10 lg:p-14", tone.surface, shapeClasses[section.shape])}>
        {section.eyebrow ? <Label tone={tone.label}>{section.eyebrow}</Label> : null}
        <SectionTitle
          id={titleId}
          heading={section.heading}
          accentClass={tone.accent}
          className="mt-3 max-w-[24ch] text-[length:clamp(1.75rem,3.5vw,2.5rem)]"
        />
        <div className={cn("mt-5 max-w-[62ch] space-y-4 text-[17px] leading-relaxed", tone.muted)}>
          {section.paragraphs.map((paragraph, index) => (
            <p key={index}>{paragraph}</p>
          ))}
        </div>
        {section.cta ? (
          <ButtonLink href={section.cta.href} variant={tone.button} className="mt-7">
            {section.cta.label}
            <ArrowRightIcon className="size-[18px]" />
          </ButtonLink>
        ) : null}
      </div>
    </section>
  );
}
