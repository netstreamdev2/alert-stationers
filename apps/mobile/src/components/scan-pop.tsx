import { CameraView, useCameraPermissions, type BarcodeScanningResult } from "expo-camera";
import { useEffect } from "react";
import { BackHandler, StyleSheet, useWindowDimensions, View } from "react-native";
import Animated, {
  FadeIn,
  FadeOut,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withSequence,
  withTiming,
} from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { CheckIcon } from "@/components/icons";
import { Press } from "@/components/press";
import { Text } from "@/components/text";
import type { PickRow } from "@/lib/picking";
import { control, icon, motion, radius, space, useColors } from "@/theme";

/** Barcodes on stationery: retail EAN/UPC, plus the Code 128/39 and QR labels shelves use. */
const BARCODE_TYPES = ["ean13", "ean8", "upc_a", "upc_e", "code128", "code39", "qr"] as const;

/** Barcodes and SKUs are letters, digits and dashes; anything else (a web link in a QR code…) isn't ours. */
const PRODUCT_CODE = /^[A-Za-z0-9-]{1,32}$/;

/** "laser" is the scanner built into a warehouse handheld. */
export type Source = "camera" | "typed" | "laser";
/** What a refused code turned out to be: undefined while looking, null when the store doesn't sell it. */
export type Scanned = { name: string; option: string | null; sku: string } | null | undefined;
/** The last scan or typed code, and what came of it. `at` tells one attempt from the next. */
export type Outcome =
  | { ok: true; source: Source; name: string; qty: number; need: number; at: number }
  | { ok: false; source: Source; kind: "wrong" | "extra" | "failed"; code: string; message: string; scanned: Scanned; at: number };

export const describe = (item: { name: string; option: string | null }) => `${item.name}${item.option ? ` · ${item.option}` : ""}`;

/**
 * The scanner, called up one item at a time. A frameless window onto the camera fades in over the
 * paper: a good scan turns it green with a tick and it fades away on its own; a wrong one gives it
 * one small shake and asks for the right item. Calm on purpose. Nothing runs the camera between
 * scans, so it never counts what it happens to pass on the shelf.
 */
export function ScanPop({
  open,
  onClose,
  onBarcode,
  outcome,
  checking,
  expected,
  torch,
  onTorch,
  sound,
  onSound,
}: {
  open: boolean;
  onClose: () => void;
  onBarcode: (result: BarcodeScanningResult) => void;
  /** The last camera answer since this scanner opened, if any. */
  outcome: Outcome | null;
  checking: boolean;
  /** The line to look for next (any line in the order counts). */
  expected: PickRow | null;
  torch: boolean;
  onTorch: () => void;
  sound: boolean;
  onSound: () => void;
}) {
  const c = useColors();
  const insets = useSafeAreaInsets();
  const { width, height } = useWindowDimensions();
  const reduceMotion = useReducedMotion();
  const [permission, requestPermission] = useCameraPermissions();
  const done = outcome?.ok === true;
  const miss = outcome && !outcome.ok ? outcome : null;

  // Android's back button closes the scanner, not the order.
  useEffect(() => {
    if (!open) return;
    const sub = BackHandler.addEventListener("hardwareBackPress", () => {
      onClose();
      return true;
    });
    return () => sub.remove();
  }, [open, onClose]);

  const side = width - space[5] * 2;
  const tall = Math.min(side * 0.85, height * 0.42);

  // A wrong item: the window gives one small shake. The only movement in the scanner.
  const shake = useSharedValue(0);
  const missAt = miss?.at;
  useEffect(() => {
    if (missAt === undefined || reduceMotion) return;
    shake.set(
      withSequence(
        withTiming(-8, { duration: 50 }),
        withTiming(8, { duration: 50 }),
        withTiming(-4, { duration: 50 }),
        withTiming(0, { duration: 50 }),
      ),
    );
  }, [missAt, reduceMotion, shake]);
  const shakeStyle = useAnimatedStyle(() => ({ transform: [{ translateX: shake.get() }] }));

  let inside: React.ReactNode;
  if (!permission) inside = null;
  else if (!permission.granted) {
    inside = (
      <View style={styles.cameraMessage}>
        <Text size="label" weight="bold" color="onContrast" align="center">
          {permission.canAskAgain
            ? "Let the app use the camera to scan items"
            : "Camera access is off. Turn it on in the phone's settings, or type the code on the list."}
        </Text>
        {permission.canAskAgain ? (
          <Press
            accessibilityLabel="Allow the camera"
            onPress={() => void requestPermission()}
            style={[styles.allow, { backgroundColor: c.paper }]}
          >
            <Text size="label" weight="bold">
              Allow the camera
            </Text>
          </Press>
        ) : null}
      </View>
    );
  } else {
    inside = (
      <CameraView
        style={StyleSheet.absoluteFill}
        facing="back"
        enableTorch={torch}
        barcodeScannerSettings={{ barcodeTypes: [...BARCODE_TYPES] }}
        // Once it has counted, it stops looking: one press, one item.
        onBarcodeScanned={done ? undefined : onBarcode}
      />
    );
  }

  const status = done ? null : miss ? null : checking ? "Checking…" : permission?.granted ? "Hold the barcode inside the corners" : null;

  return (
    // Always mounted, so the scanner animates away instead of vanishing when it closes.
    <View style={StyleSheet.absoluteFill} pointerEvents="box-none">
      {open ? (
        <>
          {/* Clean paper over the list (nothing shows through): tap it to put the scanner away. */}
          <Animated.View
            entering={FadeIn.duration(motion.duration.quick)}
            exiting={FadeOut.duration(motion.duration.quick)}
            style={[StyleSheet.absoluteFill, { backgroundColor: c.paper }]}
          >
            <Press accessibilityLabel="Close the scanner" onPress={onClose} scaleTo={1} style={StyleSheet.absoluteFill} />
          </Animated.View>

          <Animated.View
            entering={FadeIn.duration(motion.duration.quick)}
            exiting={FadeOut.duration(motion.duration.quick)}
            accessibilityViewIsModal
            style={[styles.stage, { paddingTop: insets.top + space[6], paddingBottom: insets.bottom + space[5] }]}
            pointerEvents="box-none"
          >
            <View style={styles.looking}>
              <Text size="caption" weight="extrabold" color="pink" uppercase trackingEm={0.12}>
                {expected ? "Looking for" : "Scan"}
              </Text>
              {expected ? (
                <>
                  <Text size="heading" weight="extrabold" display numberOfLines={2}>
                    {describe(expected)}
                  </Text>
                  <Text size="small" color="inkSoft">
                    {[
                      expected.shelf ? `Shelf ${expected.shelf}` : null,
                      `${expected.need - expected.picked} to go`,
                      "or any item on the list",
                    ]
                      .filter(Boolean)
                      .join(" · ")}
                  </Text>
                </>
              ) : (
                <Text size="heading" weight="extrabold" display>
                  Any item on the list
                </Text>
              )}
            </View>

            <Animated.View style={[styles.window, { width: side, height: tall, backgroundColor: c.contrast }, shakeStyle]}>
              {inside}
              {permission?.granted && !done ? (
                <View pointerEvents="none" style={styles.aim}>
                  {(["tl", "tr", "bl", "br"] as const).map((corner) => (
                    <View key={corner} style={[styles.corner, cornerStyle[corner], { borderColor: miss ? c.error : c.paper }]} />
                  ))}
                </View>
              ) : null}
              {done && outcome?.ok ? (
                <View style={[StyleSheet.absoluteFill, styles.flood, { backgroundColor: c.success }]} accessibilityLiveRegion="assertive">
                  <CheckIcon color={c.paper} size={icon.xl * 2} strokeWidth={3} />
                  <Text size="hero" weight="extrabold" display color="paper" align="center" style={styles.floodText}>
                    {outcome.qty >= outcome.need ? "All in" : "Counted"}
                  </Text>
                  <Text size="label" weight="bold" color="paper" align="center" numberOfLines={2} style={styles.floodText}>
                    {`${outcome.name} · ${outcome.qty} of ${outcome.need}`}
                  </Text>
                </View>
              ) : null}
            </Animated.View>

            <View style={styles.answer} accessibilityLiveRegion="polite">
              {miss ? (
                <View style={[styles.miss, { borderLeftColor: c.error }]}>
                  <Text size="label" weight="extrabold" color="error">
                    {miss.kind === "wrong"
                      ? "Wrong item. Scan again."
                      : miss.kind === "extra"
                        ? "One too many. Put it back."
                        : "That didn't count."}
                  </Text>
                  <Text size="small" color="inkSoft">
                    {miss.kind === "wrong"
                      ? miss.scanned === undefined
                        ? "Checking what that was…"
                        : miss.scanned
                          ? `That's ${describe(miss.scanned)}. It isn't in this order.`
                          : PRODUCT_CODE.test(miss.code)
                            ? `We don't sell that code (${miss.code}).`
                            : "That isn't a product barcode. Find the one on the item's label."
                      : miss.message}
                  </Text>
                </View>
              ) : status ? (
                <Text size="label" weight="bold" color="muted" align="center">
                  {status}
                </Text>
              ) : null}
            </View>

            <View style={styles.tools}>
              {permission?.granted ? (
                <>
                  <Press
                    accessibilityLabel={torch ? "Torch off" : "Torch on"}
                    onPress={onTorch}
                    style={[styles.tool, { backgroundColor: torch ? c.tintButter : "transparent" }]}
                  >
                    <Text size="label" weight="bold">
                      {torch ? "Torch off" : "Torch"}
                    </Text>
                  </Press>
                  <Press accessibilityLabel={sound ? "Mute the scan beep" : "Turn the scan beep on"} onPress={onSound} style={styles.tool}>
                    <Text size="label" weight="bold">
                      {sound ? "Mute" : "Sound on"}
                    </Text>
                  </Press>
                </>
              ) : null}
              <Press accessibilityLabel="Close the scanner" onPress={onClose} style={[styles.tool, { backgroundColor: c.ink }]}>
                <Text size="label" weight="bold" color="paper">
                  Close
                </Text>
              </Press>
            </View>
          </Animated.View>
        </>
      ) : null}
    </View>
  );
}

const cornerStyle = StyleSheet.create({
  tl: { top: 0, left: 0, borderTopWidth: 4, borderLeftWidth: 4, borderTopLeftRadius: radius.field },
  tr: { top: 0, right: 0, borderTopWidth: 4, borderRightWidth: 4, borderTopRightRadius: radius.field },
  bl: { bottom: 0, left: 0, borderBottomWidth: 4, borderLeftWidth: 4, borderBottomLeftRadius: radius.field },
  br: { bottom: 0, right: 0, borderBottomWidth: 4, borderRightWidth: 4, borderBottomRightRadius: radius.field },
});

const styles = StyleSheet.create({
  // Everything stacks in the middle of the screen, straight on the paper: no sheet, no card.
  stage: {
    position: "absolute",
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    alignItems: "center",
    justifyContent: "center",
    gap: space[5],
    paddingHorizontal: space[5],
  },
  looking: { alignSelf: "stretch", gap: space[1] },
  // The one shape on screen: a big soft-cornered window onto the camera, no frame around it.
  window: { borderRadius: radius.sheet, overflow: "hidden", alignItems: "center", justifyContent: "center" },
  aim: { position: "absolute", width: "70%", height: "56%" },
  corner: { position: "absolute", width: space[8], height: space[8] },
  flood: { alignItems: "center", justifyContent: "center", gap: space[3], paddingHorizontal: space[10], paddingVertical: space[10] },
  floodText: { paddingVertical: space[1] },
  cameraMessage: { padding: space[6], gap: space[4], alignItems: "center" },
  allow: {
    height: control.pill + space[2],
    paddingHorizontal: space[5],
    borderRadius: radius.pill,
    alignItems: "center",
    justifyContent: "center",
  },
  answer: { alignSelf: "stretch", minHeight: control.button },
  miss: { borderLeftWidth: 3, paddingLeft: space[4], paddingVertical: space[2], gap: space[1] },
  tools: { flexDirection: "row", gap: space[2], alignSelf: "center" },
  tool: {
    minHeight: control.round,
    paddingHorizontal: space[5],
    borderRadius: radius.pill,
    alignItems: "center",
    justifyContent: "center",
  },
});
