import { useLocalSearchParams } from "expo-router";
import { ScrollView, StyleSheet, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { GlassCard } from "@/components/account-ui";
import { Label, ScreenHeader } from "@/components/chrome";
import { Text } from "@/components/text";
import { space } from "@/theme";

/**
 * Policies. The binding text is Alert Stationers' to write; these pages never invent it. Privacy
 * states, factually, what this app stores and where, ready to sit under the client's policy.
 */
interface Section {
  heading: string;
  lines: string[];
}

const DOCS: Record<string, { title: string; heading: string; accent: string; intro: string; sections: Section[]; pending: string }> = {
  privacy: {
    title: "Privacy",
    heading: "Your information,",
    accent: "kept to the minimum.",
    intro: "What this app keeps about you, why, and where. Alert Stationers' full privacy policy will sit alongside this.",
    sections: [
      {
        heading: "What we keep",
        lines: [
          "Your email address, to sign you in.",
          "Your name and mobile number, if you add them, for your orders and collection updates.",
          "Delivery addresses you give at checkout, for that order.",
          "Your bag and your orders, so you can see them on the website and in the app.",
          "Whether you want marketing, and when you last changed that. It's off unless you switch it on.",
        ],
      },
      {
        heading: "What we never keep",
        lines: [
          "Card details. You pay on the payment provider's secure page; card numbers never reach our servers.",
          "Passwords. You sign in with a code we email you.",
        ],
      },
      {
        heading: "Where it lives",
        lines: [
          "In the store's database, hosted in Ireland (EU), protected so each shopper can only ever see their own information.",
          "On your phone, your sign-in is kept in the phone's secure keystore, not in ordinary app storage.",
        ],
      },
      {
        heading: "Your rights",
        lines: [
          "Under South Africa's Protection of Personal Information Act (POPIA) you can ask to see the information held about you, have it corrected, or have it deleted.",
          "You can withdraw marketing consent at any time in Account settings.",
        ],
      },
    ],
    pending: "The store's information officer and how to reach them will be added with the full policy.",
  },
  terms: {
    title: "Terms of use",
    heading: "The terms,",
    accent: "in plain words.",
    intro: "Alert Stationers' terms of use and sale are being finalised. They'll appear here in full, and you'll be told when they change.",
    sections: [
      {
        heading: "What they'll cover",
        lines: [
          "Accounts and signing in.",
          "Prices, specials and how stock is held in your bag.",
          "Payment, delivery and collection.",
          "Returns, refunds and what happens if something sells out.",
        ],
      },
    ],
    pending: "Until the final terms are published, nothing here adds to or changes your rights under South African consumer law.",
  },
  refunds: {
    title: "Returns & refunds",
    heading: "Returns and refunds,",
    accent: "clearly.",
    intro: "Alert Stationers' returns policy is being finalised. What's already true of how this store works:",
    sections: [
      {
        heading: "If something you paid for runs out",
        lines: [
          "You choose: an alternative, waiting for it, or a refund back the way you paid.",
          "Refunds go back automatically through the payment provider. You never have to send proof or chase it.",
        ],
      },
      {
        heading: "Coming with the full policy",
        lines: ["What can be returned, and for how long.", "How returns are handed over.", "How long refunds take to reach you."],
      },
    ],
    pending: "Your rights under the Consumer Protection Act apply whatever the policy says.",
  },
};

export default function LegalDoc() {
  const insets = useSafeAreaInsets();
  const { doc } = useLocalSearchParams<{ doc: string }>();
  const page = DOCS[doc] ?? DOCS.terms!;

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
