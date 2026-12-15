import { qrPath } from "@alert/core/qr";
import { addressLine, collectQrText, formatCollectCode, formatPhone, holdText, type Store } from "@alert/core/stores";
import { useMemo, useState } from "react";
import { ActivityIndicator, Linking, StyleSheet, View } from "react-native";
import Svg, { Path } from "react-native-svg";
import { Label } from "@/components/chrome";
import { Press } from "@/components/press";
import { Text } from "@/components/text";
import { shareOrderPdf, useCollectPass } from "@/lib/collect-pass";
import type { AppOrder } from "@/lib/orders";
import { control, radius, space, useColors } from "@/theme";

const QUIET = 4;

/**
 * The collection pass on the order screen: the code to read out, the QR the store scans (ink on
 * sheet white in both themes, so it always scans), where to go, and the pass as a PDF to keep.
 */
export function CollectPassCard({ order, store }: { order: AppOrder; store: Store | null }) {
  const c = useColors();
  const pass = useCollectPass(order);
  const [sharing, setSharing] = useState<null | "collect-pass">(null);
  const [error, setError] = useState<string | null>(null);
  const qr = useMemo(() => (pass.data ? qrPath(collectQrText(pass.data.number, pass.data.code)) : null), [pass.data]);

  async function save() {
    setSharing("collect-pass");
    setError(null);
    try {
      await shareOrderPdf(order.id, "collect-pass");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Something went wrong.");
    } finally {
      setSharing(null);
    }
  }

  return (
    <View style={styles.wrap}>
      <Label>Collection code</Label>
      {pass.isPending ? (
        <View style={styles.loading}>
          <ActivityIndicator color={c.pink} />
        </View>
      ) : pass.isError || !pass.data || !qr ? (
        <Press accessibilityLabel="Try loading the collection code again" onPress={() => void pass.refetch()} style={styles.retry}>
          <Text size="body" color="muted">
            We couldn&rsquo;t load your code just now.{" "}
            <Text size="body" weight="bold" color="pink">
              Try again
            </Text>
          </Text>
        </Press>
      ) : (
        <View style={styles.pass}>
          <View
            style={[styles.qr, { backgroundColor: c.sheet }]}
            accessible
            accessibilityRole="image"
            accessibilityLabel={`QR code for collecting order ${order.id}`}
          >
            <Svg width="100%" height="100%" viewBox={`${-QUIET} ${-QUIET} ${qr.size + QUIET * 2} ${qr.size + QUIET * 2}`}>
              <Path d={qr.d} fill={c.onSheet} />
            </Svg>
          </View>
          <Text
            size="display"
            weight="extrabold"
            display
            numeric
            align="center"
            accessibilityLabel={`Code ${pass.data.code.split("").join(" ")}`}
            selectable
          >
            {formatCollectCode(pass.data.code)}
          </Text>
          <Text size="body" color="inkSoft" align="center">
            Show this at the counter. Keep it to yourself: anyone with it can collect the order.
          </Text>
        </View>
      )}

      {store ? (
        <View style={[styles.store, { borderTopColor: c.line }]}>
          <Text size="label" weight="bold">
            {store.name}
          </Text>
          <Text size="small" color="muted">
            {addressLine(store)}
          </Text>
          <Text size="small" color="muted">
            {`${holdText(store.holdDays)} once it’s ready.`}
          </Text>
        </View>
      ) : null}

      <View style={styles.actions}>
        <Press
          accessibilityLabel="Save or share the collection pass as a PDF"
          onPress={() => void save()}
          haptic
          style={[styles.action, { backgroundColor: c.ink }]}
        >
          {sharing ? (
            <ActivityIndicator color={c.paper} />
          ) : (
            <Text size="body" weight="bold" color="paper">
              Collection pass (PDF)
            </Text>
          )}
        </Press>
        {store ? (
          <Press
            accessibilityLabel={`Call ${store.name}, ${formatPhone(store.phone)}`}
            onPress={() => void Linking.openURL(`tel:${store.phone}`)}
            style={[styles.action, { borderColor: c.line, borderWidth: 1 }]}
          >
            <Text size="body" weight="bold" numeric>
              {`Call ${formatPhone(store.phone)}`}
            </Text>
          </Press>
        ) : null}
      </View>
      {error ? (
        <Text size="small" weight="semibold" color="error" accessibilityLiveRegion="polite">
          {error}
        </Text>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { marginTop: space[5], gap: space[3] },
  loading: { paddingVertical: space[8], alignItems: "center" },
  pass: { alignItems: "center", gap: space[3], paddingVertical: space[2] },
  // Big enough for a counter scanner at arm's length.
  qr: { width: space[12] * 4 + space[4], height: space[12] * 4 + space[4], borderRadius: radius.tile, overflow: "hidden" },
  retry: { paddingVertical: space[2] },
  store: { borderTopWidth: StyleSheet.hairlineWidth, paddingTop: space[3], gap: space.half },
  actions: { flexDirection: "row", flexWrap: "wrap", gap: space[2] },
  action: {
    flexGrow: 1,
    minHeight: control.pill + space[2],
    borderRadius: radius.pill,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: space[4],
  },
});
