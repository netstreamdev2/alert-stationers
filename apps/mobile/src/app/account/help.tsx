import { HELP_QUESTIONS } from "@alert/core/policies";
import { useState } from "react";
import { LayoutAnimation, ScrollView, StyleSheet, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { GlassCard } from "@/components/account-ui";
import { Label, ScreenHeader } from "@/components/chrome";
import { MinusIcon, PlusIcon } from "@/components/icons";
import { Press } from "@/components/press";
import { Text } from "@/components/text";
import { alpha, icon, space, type, useColors } from "@/theme";

function Question({ q, a, last }: { q: string; a: string; last: boolean }) {
  const c = useColors();
  const [open, setOpen] = useState(false);
  return (
    <View style={[styles.item, !last && { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: alpha(c.ink, 0.1) }]}>
      <Press
        accessibilityRole="button"
        accessibilityState={{ expanded: open }}
        accessibilityLabel={q}
        onPress={() => {
          LayoutAnimation.configureNext(LayoutAnimation.Presets.easeInEaseOut);
          setOpen((v) => !v);
        }}
        scaleTo={0.99}
        style={styles.question}
      >
        <Text size="label" weight="semibold" style={styles.flex}>
          {q}
        </Text>
        {open ? <MinusIcon color={c.pink} size={icon.sm} /> : <PlusIcon color={c.ink} size={icon.sm} />}
      </Press>
      {open ? (
        <Text size="body" color="inkSoft" style={styles.answer}>
          {a}
        </Text>
      ) : null}
    </View>
  );
}

export default function Help() {
  const insets = useSafeAreaInsets();
  return (
    <View style={styles.screen}>
      <ScreenHeader title="Help & support" back />
      <ScrollView contentContainerStyle={[styles.content, { paddingBottom: insets.bottom + space[10] }]}>
        <GlassCard tone="sage">
          <Text size="hero" weight="extrabold" display>
            How can we{" "}
            <Text accent size="hero" color="pink">
              help?
            </Text>
          </Text>
          <Text size="bodyLg" color="inkSoft">
            Quick answers first. Talking to the store comes next.
          </Text>
        </GlassCard>

        <View style={styles.group}>
          <Label>Common questions</Label>
          <GlassCard padded={false}>
            {HELP_QUESTIONS.map((item, i) => (
              <Question key={item.q} q={item.q} a={item.a} last={i === HELP_QUESTIONS.length - 1} />
            ))}
          </GlassCard>
        </View>

        <View style={styles.group}>
          <Label>Talk to the store</Label>
          <GlassCard>
            <Text size="title" weight="bold">
              Contact details are on their way
            </Text>
            <Text size="body" color="inkSoft">
              The store&rsquo;s contact details and hours will appear here once Alert Stationers confirms them, along with a way to ask about a specific order.
            </Text>
          </GlassCard>
        </View>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  flex: { flex: 1 },
  content: { paddingHorizontal: space[5], gap: space[5] },
  group: { gap: space[3] },
  item: { paddingHorizontal: space[5] },
  question: { flexDirection: "row", alignItems: "center", gap: space[3], paddingVertical: space[4] },
  answer: { paddingBottom: space[4], lineHeight: type.bodyLg.line },
});
