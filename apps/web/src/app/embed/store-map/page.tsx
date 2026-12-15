import type { Metadata } from "next";
import { EmbeddedStoreMap } from "./embedded-store-map";

export const metadata: Metadata = { title: "Store map", robots: { index: false, follow: false } };

/**
 * The collection store map, for the app's web view only: the map and nothing else. The app sends
 * the stores, the shopper's position and the route as messages (never in the address), and hears
 * back which pin was tapped. Opened anywhere else it shows an empty map of KwaZulu-Natal.
 */
export default function StoreMapEmbed() {
  return (
    <main id="main" className="h-dvh w-full">
      <EmbeddedStoreMap />
    </main>
  );
}
