import { StyleSheet, View } from "react-native";
import { ComingScreen, GlassCard } from "@/components/account-ui";
import { Text } from "@/components/text";
import { space } from "@/theme";

const STEPS = [
  { title: "Choose the order and items", body: "Pick what you're sending back from your orders, and how many." },
  { title: "Tell us why", body: "Wrong item, damaged, or changed your mind. A photo helps with damage." },
  { title: "Hand it over", body: "We'll tell you exactly how once it's approved, then you follow the return here like an order." },
];

export default function Returns() {
  return (
    <ComingScreen
      title="Returns"
      eyebrow="Returns"
      heading="Send it back,"
      accent="without the fuss."
      body="You'll start a return from any delivered or collected order and follow it here until it's done. What can be returned, and for how long, follows Alert Stationers' returns policy, which is being finalised."
    >
      <GlassCard>
        <Text size="caption" weight="semibold" color="muted" uppercase trackingEm={0.1}>
          How it will work
        </Text>
        {STEPS.map((step, i) => (
          <View key={step.title} style={styles.step}>
            <Text accent size="hero" color="pink" style={styles.num}>
              {String(i + 1)}
            </Text>
            <View style={styles.flex}>
              <Text size="label" weight="bold">
                {step.title}
              </Text>
              <Text size="body" color="inkSoft">
                {step.body}
              </Text>
            </View>
          </View>
        ))}
      </GlassCard>
    </ComingScreen>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1, gap: space.half },
  step: { flexDirection: "row", gap: space[4], marginTop: space[3] },
  num: { width: space[6] },
});
