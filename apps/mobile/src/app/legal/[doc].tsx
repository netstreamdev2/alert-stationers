import { POLICY_DOCS, isPolicyKey } from "@alert/core/policies";
import { useLocalSearchParams } from "expo-router";
import { ScrollView, StyleSheet, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { GlassCard } from "@/components/account-ui";
import { Label, ScreenHeader } from "@/components/chrome";
import { Text } from "@/components/text";
import { space } from "@/theme";

/** Policies: the same text as the website's /legal pages, from @alert/core/policies. */
export default function LegalDoc() {
  const insets = useSafeAreaInsets();
  const { doc } = useLocalSearchParams<{ doc: string }>();
  const page = POLICY_DOCS[doc && isPolicyKey(doc) ? doc : "terms"];

  return (
    <View style={styles.screen}>
      <ScreenHeader title={page.title} back />
      <ScrollView contentContainerStyle={[styles.content, { paddingBottom: insets.bottom + space[10] }]}>
        <GlassCard tone="lilac">
          <Text size="hero" weight="extrabold" display accessibilityRole="header">
            {page.heading}{" "}
            <Text accent size="hero" color="pink">
              {page.accent}
            </Text>
          </Text>
          <Text size="bodyLg" color="inkSoft">
            {page.intro}
          </Text>
        </GlassCard>

        {page.sections.map((section) => (
          <View key={section.heading} style={styles.group}>
            <Label>{section.heading}</Label>
            <GlassCard>
              {section.lines.map((line) => (
                <View key={line} style={styles.line}>
                  <Text size="body" color="pink" weight="bold">
                    —
                  </Text>
                  <Text size="body" color="inkSoft" style={styles.flex}>
                    {line}
                  </Text>
                </View>
              ))}
            </GlassCard>
          </View>
        ))}

        <Text size="small" color="muted" align="center" style={styles.pending}>
          {page.pending}
        </Text>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  flex: { flex: 1 },
  content: { paddingHorizontal: space[5], gap: space[5] },
  group: { gap: space[3] },
  line: { flexDirection: "row", gap: space[3], marginVertical: space[1] },
  pending: { paddingHorizontal: space[4] },
});
