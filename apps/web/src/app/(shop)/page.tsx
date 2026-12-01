import { HOME_KEY } from "@alert/content";
import { ContentLive } from "@/components/home/content-live";
import { HomeSections } from "@/components/home/sections";
import { getHome } from "@/lib/content";

/** The home page, composed by staff in the CMS. Until something is published it shows the built-in default. */
export default async function HomePage() {
  const { doc, version } = await getHome();
  return (
    <>
      <HomeSections doc={doc} />
      <ContentLive docKey={HOME_KEY} version={version} />
    </>
  );
}
