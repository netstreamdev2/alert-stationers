import { canHandOver, collectProblem, type CollectOrder } from "@alert/db/collect";
import { formatDateTimeSA } from "@alert/core/time";
import { CameraView, useCameraPermissions } from "expo-camera";
import * as Haptics from "expo-haptics";
import { useRef, useState } from "react";
import { ScrollView, StyleSheet, TextInput, View } from "react-native";
import Animated, { FadeIn, FadeInDown } from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { ChoiceSheet } from "@/components/choice-sheet";
import { Label, ScreenHeader } from "@/components/chrome";
import { CheckIcon, ScanIcon } from "@/components/icons";
import { Press } from "@/components/press";
import { Text } from "@/components/text";
import { useCollectLookup, useHandOver } from "@/lib/collecting";
import { stillHere } from "@/lib/handheld";
import { hasHardwareScanner, triggerScan, useHardwareScans } from "@/lib/hardware-scanner";
import { useScanSounds } from "@/lib/scan-sounds";
import { control, font, icon, motion, radius, space, type as typeScale, useColors } from "@/theme";

const firstName = (name: string) => name.split(" ")[0] ?? name;

/** What the order's state means at the counter. */
function standing(order: CollectOrder): { text: string; color: "success" | "warning" | "error" } {
  switch (order.status) {
    case "ready":
      return { text: "Packed and ready", color: "success" };
    case "packed":
      return { text: "Packed, ready to hand over", color: "success" };
    case "paid":
    case "packing":
      return { text: "Not packed yet. Ask them to wait, or pick it now.", color: "warning" };
    case "collected":
      return {
        text: `Already collected${order.collectedAt ? ` ${formatDateTimeSA(order.collectedAt)}` : ""}${order.collectedBy ? ` by ${order.collectedBy}` : ""}`,
        color: "error",
      };
    default:
      return { text: "This order can't be collected.", color: "error" };
  }
}

/**
 * Staff only: a customer at the counter shows the code or QR on their order page. Squeeze the
 * trigger (or use the camera, or type the 8 digits), check the name, and hand the box over.
 */
export default function HandOverScreen() {
  const c = useColors();
  const insets = useSafeAreaInsets();
  const lookup = useCollectLookup();
  const handOver = useHandOver();
  const play = useScanSounds(true);
  const [order, setOrder] = useState<CollectOrder | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [typed, setTyped] = useState("");
  const [camera, setCamera] = useState(false);
  const [asking, setAsking] = useState(false);
  const [done, setDone] = useState<CollectOrder | null>(null);
  const [permission, requestPermission] = useCameraPermissions();
  const lastCamera = useRef({ code: "", at: 0 });

  const find = (code: string) => {
    const value = code.trim();
    if (!value || lookup.isPending) return;
    stillHere();
    setProblem(null);
    setDone(null);
    lookup.mutate(value, {
      onSuccess: (answer) => {
        if (!answer.ok) {
          play("error");
          void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error);
          setProblem(collectProblem(answer));
          return;
        }
        setTyped("");
        setCamera(false);
        setOrder(answer.order);
        void Haptics.notificationAsync(
          canHandOver(answer.order) ? Haptics.NotificationFeedbackType.Success : Haptics.NotificationFeedbackType.Warning,
        );
      },
      onError: (e) => setProblem(e.message),
    });
  };

  // Every squeeze of the trigger reads their QR, while nothing covers the screen.
  useHardwareScans(!asking && !camera, find);

  const give = () => {
    if (!order) return;
    handOver.mutate(order.id, {
      onSuccess: () => {
        play("done");
        void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
        setAsking(false);
        setDone(order);
        setOrder(null);
      },
      onError: (e) => {
        setAsking(false);
        setProblem(e.message);
      },
    });
  };

  const scan = () => {
    setProblem(null);
    if (hasHardwareScanner) triggerScan();
    else {
      if (!permission?.granted) void requestPermission();
      setCamera(true);
    }
  };
  const next = () => {
    setOrder(null);
    setDone(null);
    setProblem(null);
  };

  const state = order ? standing(order) : null;
  const ready = order ? canHandOver(order) : false;

  return (
    <View style={styles.screen}>
      <ScreenHeader title="Collect" back />
      <ScrollView
        contentContainerStyle={[styles.body, { paddingBottom: insets.bottom + control.button * 2 + space[10] }]}
        keyboardShouldPersistTaps="handled"
      >
        {done ? (
          <Animated.View entering={FadeIn.duration(motion.duration.base)} style={styles.block} accessibilityLiveRegion="assertive">
            <View style={[styles.doneMark, { backgroundColor: c.success }]}>
              <CheckIcon color={c.paper} size={icon.xl} strokeWidth={3} />
            </View>
            <Text size="hero" weight="extrabold" display accessibilityRole="header">
              Collected
            </Text>
            <Text size="bodyLg" color="inkSoft">
              {`${done.number} is with ${firstName(done.name)}. They've been told.`}
            </Text>
          </Animated.View>
        ) : order && state ? (
          <Animated.View entering={FadeInDown.duration(motion.duration.base)} style={styles.block}>
            <Label>{order.number}</Label>
            <Text size="hero" weight="extrabold" display accessibilityRole="header">
              {order.name}
            </Text>
            {order.store ? (
              <Text size="label" weight="semibold" color="inkSoft">
                {`Collects at ${order.store.name}`}
              </Text>
            ) : null}
            <Text size="label" weight="bold" color={state.color} accessibilityLiveRegion="polite">
              {state.text}
            </Text>
            <View style={[styles.items, { borderColor: c.line }]}>
              {order.items.map((item, i) => (
                <View key={i} style={[styles.item, i > 0 && { borderTopColor: c.line, borderTopWidth: StyleSheet.hairlineWidth }]}>
                  <Text size="label" weight="extrabold" numeric style={styles.qty}>
                    {`${item.qty} ×`}
                  </Text>
                  <Text size="label" style={styles.flex}>
                    {item.name}
                    {item.option ? (
                      <Text size="label" color="muted">
                        {` · ${item.option}`}
                      </Text>
                    ) : null}
                  </Text>
                </View>
              ))}
            </View>
          </Animated.View>
        ) : (
          <View style={styles.block}>
            <Text size="hero" weight="extrabold" display accessibilityRole="header">
              Customer{" "}
              <Text accent size="hero" color="pink">
                here?
              </Text>
            </Text>
            <Text size="bodyLg" color="inkSoft">
              {hasHardwareScanner
                ? "Squeeze the trigger on the QR on their order page."
                : "Scan the QR on their order page, or type their code."}
            </Text>
          </View>
        )}

        {camera && !order && !done ? (
          <View style={[styles.camera, { backgroundColor: c.contrast }]}>
            {permission?.granted ? (
              <CameraView
                style={StyleSheet.absoluteFill}
                facing="back"
                barcodeScannerSettings={{ barcodeTypes: ["qr"] }}
                onBarcodeScanned={({ data }) => {
                  // The camera reports the same code many times a second; one look is enough.
                  const now = Date.now();
                  if (data === lastCamera.current.code && now - lastCamera.current.at < 3000) return;
                  lastCamera.current = { code: data, at: now };
                  find(data);
                }}
              />
            ) : (
              <Text size="label" weight="bold" color="onContrast" align="center" style={styles.cameraText}>
                {permission?.canAskAgain === false
                  ? "Camera access is off. Turn it on in the phone's settings, or type the code."
                  : "Allow the camera to scan their QR."}
              </Text>
            )}
          </View>
        ) : null}

        {problem ? (
          <View style={[styles.problem, { borderLeftColor: c.error }]} accessibilityLiveRegion="assertive">
            <Text size="label" weight="bold" color="error">
              {problem}
            </Text>
          </View>
        ) : null}

        {!order && !done ? (
          <View style={styles.block}>
            <Text size="small" weight="semibold" color="muted">
              Or type the 8 digits under their QR
            </Text>
            <View style={[styles.typeRow, { borderColor: c.lineStrong }]}>
              <TextInput
                value={typed}
                onChangeText={(v) => setTyped(v.replace(/[^\d ]/g, "").slice(0, 9))}
                placeholder="0000 0000"
                placeholderTextColor={c.muted}
                keyboardType="number-pad"
                returnKeyType="done"
                onSubmitEditing={() => find(typed)}
                accessibilityLabel="Their 8-digit collection code"
                style={[styles.typeInput, { color: c.ink }]}
              />
              <Press
                accessibilityLabel="Find the order"
                disabled={typed.replace(/\s/g, "").length !== 8}
                onPress={() => find(typed)}
                style={[styles.typeButton, { backgroundColor: typed.replace(/\s/g, "").length === 8 ? c.ink : c.line }]}
              >
                <Text size="label" weight="bold" color="paper">
                  Find
                </Text>
              </Press>
            </View>
          </View>
        ) : null}
      </ScrollView>

      <View style={[styles.bar, { paddingBottom: insets.bottom + space[3], backgroundColor: c.paper, borderTopColor: c.line }]}>
        {order && ready ? (
          <Press accessibilityLabel={`Hand over to ${order.name}`} haptic onPress={() => setAsking(true)} style={[styles.button, { backgroundColor: c.brand }]}>
            <Text size="label" weight="bold" color="onBrand">
              {`Hand over to ${firstName(order.name)}`}
            </Text>
          </Press>
        ) : null}
        {order || done ? (
          <Press accessibilityLabel="Next customer" onPress={next} style={[styles.button, order && ready ? styles.quiet : { backgroundColor: c.ink }]}>
            <Text size="label" weight="bold" color={order && ready ? "muted" : "paper"}>
              {done ? "Next customer" : "Scan another"}
            </Text>
          </Press>
        ) : camera ? (
          <Press accessibilityLabel="Close the camera" onPress={() => setCamera(false)} style={[styles.button, { backgroundColor: c.ink }]}>
            <Text size="label" weight="bold" color="paper">
              Close the camera
            </Text>
          </Press>
        ) : (
          <Press
            accessibilityLabel="Scan their QR"
            accessibilityHint={hasHardwareScanner ? "Fires the scanner, like the trigger" : "Opens the camera"}
            haptic
            onPress={scan}
            style={[styles.button, styles.scanButton, { backgroundColor: c.brand }]}
          >
            <ScanIcon color={c.onBrand} size={icon.lg} strokeWidth={2.25} />
            <Text size="label" weight="bold" color="onBrand">
              {lookup.isPending ? "Checking…" : "Scan their QR"}
            </Text>
          </Press>
        )}
      </View>

      <ChoiceSheet
        open={asking && order !== null}
        onClose={() => setAsking(false)}
        title={order ? `Is this ${order.name}?` : ""}
        body="Check the name with them. The order is marked collected, and they're told straight away."
        busy={handOver.isPending}
        yes={{ label: "Yes, hand it over", onPress: give, stay: true }}
        no="Not yet"
      />
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  flex: { flex: 1 },
  body: { paddingHorizontal: space[5], paddingTop: space[2], gap: space[6] },
  block: { gap: space[2] },
  doneMark: { width: control.button, height: control.button, borderRadius: radius.pill, alignItems: "center", justifyContent: "center" },
  items: { marginTop: space[3], borderTopWidth: StyleSheet.hairlineWidth, borderBottomWidth: StyleSheet.hairlineWidth },
  item: { flexDirection: "row", gap: space[3], paddingVertical: space[3] },
  qty: { minWidth: space[10] },
  camera: { height: 260, borderRadius: radius.tile, overflow: "hidden", alignItems: "center", justifyContent: "center" },
  cameraText: { padding: space[6] },
  problem: { borderLeftWidth: 3, paddingLeft: space[4], paddingVertical: space[2] },
  typeRow: {
    flexDirection: "row",
    alignItems: "center",
    borderWidth: 1,
    borderRadius: radius.field,
    paddingLeft: space[4],
    height: control.field,
  },
  typeInput: { flex: 1, fontFamily: font.semibold, fontSize: typeScale.title.size, letterSpacing: 2, height: "100%" },
  typeButton: {
    height: control.field - space[2],
    marginRight: space[1],
    paddingHorizontal: space[5],
    borderRadius: radius.field - space[1],
    alignItems: "center",
    justifyContent: "center",
  },
  bar: {
    position: "absolute",
    left: 0,
    right: 0,
    bottom: 0,
    paddingTop: space[3],
    paddingHorizontal: space[5],
    gap: space[2],
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  button: { height: control.button, borderRadius: radius.pill, alignItems: "center", justifyContent: "center" },
  scanButton: { flexDirection: "row", gap: space[2] },
  quiet: { height: control.round },
});
