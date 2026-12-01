import { formatRand } from "@alert/core/money";
import type { PublicProduct } from "@alert/core/public";
import * as Haptics from "expo-haptics";
import { useEffect, useState } from "react";
import { StyleSheet, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useBagActions } from "@/lib/bag";
import { alpha, control, icon, radius, space, useColors } from "@/theme";
import { CheckIcon } from "./icons";
import { Press } from "./press";
import { Text } from "./text";

/** Height the add bar takes, so the scrolling page can clear it. */
export const ADD_BAR_SPACE = control.button + space[10];

/**
 * The product page's add button, fixed at the bottom. The database decides how many can be held
 * and says why when it's fewer than asked: the shopper hears that in plain words.
 */
export function AddBar({ product, optionKey, stock, unitCents }: { product: PublicProduct; optionKey: string | undefined; stock: number; unitCents: number }) {
  const c = useColors();
  const insets = useSafeAreaInsets();
  const { add, pending } = useBagActions();
  const [added, setAdded] = useState(false);
  const [note, setNote] = useState<{ text: string; error: boolean } | null>(null);
  const soldOut = stock <= 0;

  useEffect(() => {
    if (!added && !note) return;
    const timer = setTimeout(() => {
      setAdded(false);
      setNote(null);
    }, 4000);
    return () => clearTimeout(timer);
  }, [added, note]);

  async function onAdd() {
    const result = await add(product, optionKey, 1);
    if (result.ok) {
      setAdded(true);
      setNote(result.message ? { text: result.message, error: false } : null);
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    } else {
      setAdded(false);
      setNote({ text: result.message, error: true });
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error);
    }
  }

  const label = soldOut ? "Sold out for now" : pending ? "Adding…" : added ? "In your bag" : `Add to bag · ${formatRand(unitCents)}`;

  return (
    <View style={[styles.bar, { paddingBottom: Math.max(insets.bottom, space[3]) + space[2], backgroundColor: alpha(c.paper, 0.97), borderTopColor: c.line }]}>
      {note ? (
        <Text size="small" weight="semibold" color={note.error ? "error" : "inkSoft"} accessibilityLiveRegion="polite" style={styles.note}>
          {note.text}
        </Text>
      ) : null}
      <Press
        accessibilityLabel={soldOut ? "Sold out for now" : `Add ${product.name} to bag, ${formatRand(unitCents)}`}
        accessibilityState={{ disabled: soldOut || pending, busy: pending }}
        disabled={soldOut || pending}
        onPress={() => void onAdd()}
        scaleTo={0.98}
        style={[styles.button, { backgroundColor: soldOut ? c.line : c.brand, opacity: pending ? 0.8 : 1 }]}
      >
        {added && !pending ? <CheckIcon color={c.onBrand} size={icon.sm} strokeWidth={2.5} /> : null}
        <Text size="label" weight="bold" color={soldOut ? "muted" : "onBrand"}>
          {label}
        </Text>
      </Press>
    </View>
  );
}

const styles = StyleSheet.create({
  bar: { position: "absolute", left: 0, right: 0, bottom: 0, paddingHorizontal: space[5], paddingTop: space[3], borderTopWidth: StyleSheet.hairlineWidth, gap: space[2] },
  note: { textAlign: "center" },
  button: { height: control.button, borderRadius: radius.pill, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: space[2] },
});
