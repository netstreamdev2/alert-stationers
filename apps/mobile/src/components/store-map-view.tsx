import type { Point } from "@alert/core/stores";
import { useEffect, useMemo, useRef, useState } from "react";
import { Linking, StyleSheet, View } from "react-native";
import { WebView, type WebViewMessageEvent } from "react-native-webview";
import { z } from "zod";
import { API_ORIGIN } from "@/lib/api";
import { useColors, useIsDark } from "@/theme";

export interface MapStore extends Point {
  id: string;
  label: string;
}

/** Room to keep clear over the map (the back button, a drawer). */
export interface MapInsets {
  top: number;
  bottom: number;
  left: number;
  right: number;
  /** How much of the map's bottom edge the app covers (a sheet): the map's credits move above it. */
  covered?: number;
}

const EMBED_PATH = "/embed/store-map";
/** The map's attribution links, the only ones that may leave the map (to the browser). */
const CREDIT_LINK = /^https:\/\/(www\.mapbox\.com|apps\.mapbox\.com|www\.openstreetmap\.org)\//;
function originOf(url: string): string | null {
  try {
    return new URL(url).origin;
  } catch {
    return null;
  }
}

const fromMap = z.discriminatedUnion("type", [z.object({ type: z.literal("ready") }), z.object({ type: z.literal("select"), id: z.string().uuid() })]);

/**
 * The store map: the website's map page in a web view (Mapbox's native map needs a custom build;
 * this runs in Expo Go and looks the same as the website). It may load only that one page from our
 * own origin. The stores, the shopper's position and the route go in as messages, never in the
 * address, and the only thing that comes back is which pin was tapped.
 */
export function StoreMapView({
  stores,
  selected,
  me,
  route,
  insets,
  onSelect,
}: {
  stores: MapStore[];
  selected: string | null;
  me: Point | null;
  route: [number, number][] | null;
  insets: MapInsets;
  onSelect: (id: string) => void;
}) {
  const c = useColors();
  const dark = useIsDark();
  // The package types its props as WebViewProps & P with P = undefined (never); an empty object fixes that.
  const web = useRef<WebView<object>>(null);
  const [ready, setReady] = useState(false);
  // The page is fixed for the life of the view; a theme change reloads it in the other scheme, and
  // the page says "ready" again once its map is up (it repeats that until it hears from the app).
  const uri = useMemo(() => `${API_ORIGIN}${EMBED_PATH}?scheme=${dark ? "dark" : "light"}`, [dark]);

  const message = useMemo(
    () => JSON.stringify({ type: "state", stores, selected, me, route, padding: insets, covered: insets.covered ?? 0 }),
    [stores, selected, me, route, insets],
  );
  useEffect(() => {
    if (ready) web.current?.postMessage(message);
  }, [message, ready]);

  function onMessage(event: WebViewMessageEvent) {
    // Only our own origin talks to the app (Android reports just the origin here, not the page).
    if (originOf(event.nativeEvent.url) !== API_ORIGIN) return;
    let json: unknown;
    try {
      json = JSON.parse(event.nativeEvent.data);
    } catch {
      return;
    }
    const parsed = fromMap.safeParse(json);
    if (!parsed.success) return;
    if (parsed.data.type === "ready") {
      setReady(true);
      // A reload (the theme changed) starts the page empty: send the state again.
      web.current?.postMessage(message);
    } else onSelect(parsed.data.id);
  }

  return (
    <View style={[StyleSheet.absoluteFill, { backgroundColor: c.tintSand }]}>
      <WebView<object>
        key={uri}
        ref={web}
        source={{ uri }}
        originWhitelist={[API_ORIGIN]}
        // The map never leaves its page. The map credits (Mapbox, OpenStreetMap) open in the browser.
        onShouldStartLoadWithRequest={(request) => {
          if (request.url.startsWith(`${API_ORIGIN}${EMBED_PATH}`)) return true;
          if (CREDIT_LINK.test(request.url)) void Linking.openURL(request.url);
          return false;
        }}
        setSupportMultipleWindows={false}
        onMessage={onMessage}
        javaScriptEnabled
        geolocationEnabled={false}
        allowFileAccess={false}
        allowsLinkPreview={false}
        mixedContentMode="never"
        webviewDebuggingEnabled={__DEV__}
        overScrollMode="never"
        bounces={false}
        style={[styles.web, { backgroundColor: c.tintSand }]}
        accessibilityLabel="Map of the stores"
      />
    </View>
  );
}

const styles = StyleSheet.create({
  web: { flex: 1 },
});
