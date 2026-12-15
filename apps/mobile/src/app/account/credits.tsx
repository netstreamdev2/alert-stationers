import { formatRand } from "@alert/core/money";
import { formatDateTimeSA } from "@alert/core/time";
import { router } from "expo-router";
import { useState } from "react";
import { StyleSheet, TextInput, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Button, ErrorState, Label, LoadingState, ScreenHeader } from "@/components/chrome";
import { FormScroll } from "@/components/form-scroll";
import { Press } from "@/components/press";
import { Text } from "@/components/text";
import { useAccount } from "@/lib/account";
import { centsToRands, randsToCents, useWallet, useWithdraw, type WalletEntry } from "@/lib/wallet";
import { control, font, radius, space, type as typeScale, useColors } from "@/theme";

const TITLES: Record<WalletEntry["kind"], string> = {
  credit: "Difference from a swapped item",
  withdrawal: "Taken out",
  reversal: "Swap undone",
  spend: "Paid towards an order",
  return: "Back in your wallet",
};

/**
 * The wallet: what a cheaper swap left over, spending it at checkout, and taking it out. Flat on paper: the balance, a rule,
 * the history. Taking money out sends it back to how the customer paid, nowhere else.
 */
export default function Wallet() {
  const c = useColors();
  const insets = useSafeAreaInsets();
  const { account } = useAccount();
  const wallet = useWallet(Boolean(account));

  if (wallet.isPending) return <LoadingState label="Loading your wallet" />;
  if (wallet.isError) return <ErrorState error={wallet.error} onRetry={() => void wallet.refetch()} />;
  const { balanceCents, entries } = wallet.data;

  return (
    <View style={styles.screen}>
      <ScreenHeader title="Wallet" back />
      <FormScroll style={styles.content} paddingBottom={insets.bottom + space[10]}>
        <Text size="body" color="inkSoft">
          When we swap a missing item for one that costs less, the difference lands here instead of a small refund. Use it at checkout, or
          take it out whenever you like: it goes back to how you paid.
        </Text>

        <View style={[styles.block, { borderTopColor: c.line }]}>
          <Label>In your wallet</Label>
          <Text size="display" weight="extrabold" display numeric>
            {formatRand(balanceCents)}
          </Text>
          {balanceCents > 0 ? (
            <Withdraw key={balanceCents} balanceCents={balanceCents} />
          ) : (
            <Text size="small" color="muted">
              Nothing in it right now.
            </Text>
          )}
        </View>

        <View style={styles.history}>
          <Text size="caption" weight="extrabold" color="pink" uppercase trackingEm={0.1} accessibilityRole="header">
            History
          </Text>
          {entries.length === 0 ? (
            <View style={[styles.row, { borderTopColor: c.line }]}>
              <Text size="body" color="muted">
                No money in or out yet. If an item you ordered runs out and you pick a cheaper one instead, the difference shows up here.
              </Text>
            </View>
          ) : (
            entries.map((e) => (
              <View key={e.id} style={[styles.row, styles.entry, { borderTopColor: c.line }]}>
                <View style={styles.flex}>
                  <Text size="label" weight="semibold">
                    {TITLES[e.kind]}
                  </Text>
                  <Text size="small" color="inkSoft">
                    {e.note}
                  </Text>
                  <View style={styles.meta}>
                    <Text size="small" color="muted">
                      {formatDateTimeSA(e.at)}
                    </Text>
                    {e.orderNumber ? (
                      <Press
                        accessibilityRole="link"
                        accessibilityLabel={`Order ${e.orderNumber}`}
                        onPress={() => router.push({ pathname: "/orders/[number]", params: { number: e.orderNumber! } })}
                        hitSlop={8}
                      >
                        <Text size="small" weight="semibold" style={styles.link}>
                          {e.orderNumber}
                        </Text>
                      </Press>
                    ) : null}
                  </View>
                </View>
                <Text size="label" weight="bold" numeric color={e.cents > 0 ? "success" : "ink"}>
                  {`${e.cents > 0 ? "+" : "−"}${formatRand(Math.abs(e.cents))}`}
                </Text>
              </View>
            ))
          )}
        </View>
      </FormScroll>
    </View>
  );
}

function Withdraw({ balanceCents }: { balanceCents: number }) {
  const c = useColors();
  const withdraw = useWithdraw();
  const [amount, setAmount] = useState(centsToRands(balanceCents));
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null);

  function send() {
    if (withdraw.isPending) return;
    const cents = randsToCents(amount);
    if (cents === null || cents < 1) return setError("Enter an amount in rands, like 45.50.");
    setError(null);
    withdraw.mutate(cents, {
      onSuccess: (left) => setDone(`On its way back to how you paid. ${formatRand(left)} left.`),
      onError: (e) => setError(e instanceof Error ? e.message : "That didn't go through."),
    });
  }

  return (
    <View style={styles.withdraw}>
      <Text size="small" weight="semibold" color="muted">
        Take out
      </Text>
      <View style={[styles.field, { borderColor: c.lineStrong }]}>
        <Text size="label" weight="semibold" color="muted">
          R
        </Text>
        <TextInput
          value={amount}
          onChangeText={setAmount}
          keyboardType="decimal-pad"
          accessibilityLabel="Amount to take out, in rands"
          editable={!withdraw.isPending}
          style={[styles.input, { color: c.ink }]}
        />
      </View>
      <Button label={withdraw.isPending ? "Sending…" : "Send it back to me"} onPress={send} />
      <Text size="small" color="muted">
        It goes back to the card or account you paid with for that order.
      </Text>
      {error || done ? (
        <Text size="small" weight="semibold" color={error ? "error" : "ink"} accessibilityLiveRegion="polite">
          {error ?? done}
        </Text>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  content: { paddingHorizontal: space[5], gap: space[5] },
  block: { borderTopWidth: StyleSheet.hairlineWidth, paddingTop: space[5], gap: space[1] },
  withdraw: { marginTop: space[4], gap: space[2] },
  field: {
    flexDirection: "row",
    alignItems: "center",
    gap: space[1],
    borderWidth: 1,
    borderRadius: radius.field,
    paddingHorizontal: space[4],
    height: control.field,
  },
  input: { flex: 1, fontFamily: font.semibold, fontSize: typeScale.label.size, height: "100%" },
  history: { gap: space[2] },
  row: { borderTopWidth: StyleSheet.hairlineWidth, paddingTop: space[4], paddingBottom: space[1] },
  entry: { flexDirection: "row", alignItems: "flex-start", gap: space[4] },
  flex: { flex: 1, gap: space.half },
  meta: { flexDirection: "row", gap: space[2], flexWrap: "wrap" },
  link: { textDecorationLine: "underline" },
});
