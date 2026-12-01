import { formatRand } from "@alert/core/money";
import { StyleSheet, View } from "react-native";
import { ComingScreen, GlassCard } from "@/components/account-ui";
import { Text } from "@/components/text";
import { space } from "@/theme";

export default function Credits() {
  return (
    <ComingScreen
      title="Refunds & credits"
      eyebrow="Money back"
      heading="Refunds,"
      accent="tracked to the cent."
      body="Every refund will show here with where it's going and when it lands, and any store credit you hold with its balance."
      points={[
        "If something you paid for runs out before we pack it, you choose: an alternative, waiting for it, or a refund back the way you paid.",
        "Refunds go back automatically through the same payment provider. No forms, no emailing proof.",
        "A clear history of every refund and credit, linked to its order.",
      ]}
    >
      <GlassCard>
        <View style={styles.balance}>
          <Text size="caption" weight="semibold" color="muted" uppercase trackingEm={0.1}>
            Store credit
          </Text>
          <Text size="display" weight="extrabold" display numeric>
            {formatRand(0)}
          </Text>
          <Text size="small" color="muted">
            No refunds or credits yet.
          </Text>
        </View>
      </GlassCard>
    </ComingScreen>
  );
}

const styles = StyleSheet.create({
  balance: { gap: space[1] },
});
