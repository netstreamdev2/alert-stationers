import { formatRand } from "@alert/core/money";
import {
  shortfallChoices,
  shortfallCreditFor,
  shortfallRefundFor,
  type Shortfall,
  type ShortfallChoice,
  type ShortfallOption,
} from "@alert/core/orders";
import { formatDateTimeSA } from "@alert/core/time";
import { Image } from "expo-image";
import { router } from "expo-router";
import { useState } from "react";
import { StyleSheet, View } from "react-native";
import { Button, Label } from "@/components/chrome";
import { DetailsDrawer, type DrawerItem } from "@/components/details-drawer";
import { Press } from "@/components/press";
import { Text } from "@/components/text";
import { imageUrl } from "@/lib/api";
import { useChooseShortfall } from "@/lib/orders";
import { motion, radius, space, useColors } from "@/theme";

/**
 * Items packing couldn't find, and the customer's choice for each: one of the alternatives offered
 * (never dearer; any difference goes to their wallet), waiting for stock, or a refund. The database decides everything; this only asks.
 */
export function ShortfallCard({
  number,
  shortfalls,
  status,
  now,
}: {
  number: string;
  shortfalls: Shortfall[];
  status: string | undefined;
  now: number;
}) {
  const c = useColors();
  const open = shortfalls.filter((s) => s.choice === undefined && shortfallChoices(s, status, now).length > 0);
  const deadline = open[0]?.decideBy;
  return (
    <View style={[styles.section, { borderBottomColor: c.line }]}>
      <Label>{open.length > 0 ? "Your choice needed" : "Missing items"}</Label>
      <Text size="heading" weight="extrabold" display accessibilityRole="header">
        {open.length > 0 ? "We couldn't find everything" : "What happens with the missing items"}
      </Text>
      {open.length > 0 ? (
        <Text size="bodyLg" color="inkSoft">
          {`While packing we came up short. Choose what you'd like for each item${deadline ? ` by ${formatDateTimeSA(deadline)}` : ""}. Your order waits for your answer, and if we don't hear from you by then, we refund the item.`}
        </Text>
      ) : null}
      {shortfalls.map((s) => (
        <ShortfallItem key={s.id} number={number} s={s} choices={shortfallChoices(s, status, now)} />
      ))}
    </View>
  );
}

/** One missing item: its photo (tap for a closer look), what was decided, and the choice. */
function ShortfallItem({ number, s, choices }: { number: string; s: Shortfall; choices: ShortfallChoice[] }) {
  const c = useColors();
  const [picked, setPicked] = useState<string | null>(null);
  const [viewing, setViewing] = useState<{ item: DrawerItem; pick?: string } | null>(null);
  const label = `${s.qty} × ${s.name}${s.optionLabel ? ` · ${s.optionLabel}` : ""}`;
  const photo = s.details?.images[0];
  return (
    <View style={[styles.item, { borderTopColor: c.line }]}>
      <Press
        accessibilityLabel={`${label}. Show photos and details`}
        onPress={() =>
          setViewing({
            item: {
              eyebrow: "We couldn't find",
              name: s.name,
              priceCents: s.unitPriceCents,
              note: `You ordered ${s.qty}. ${s.qty === 1 ? "It wasn't" : "They weren't"} on the shelf when we packed.`,
              ...(s.details ? { details: s.details } : {}),
            },
          })
        }
        scaleTo={0.99}
        style={styles.original}
      >
        <View style={[styles.thumb, { backgroundColor: c.tintSand }]}>
          {photo?.startsWith("/") ? (
            <Image
              source={{ uri: imageUrl(photo) }}
              style={StyleSheet.absoluteFill}
              contentFit="contain"
              transition={motion.duration.quick}
            />
          ) : null}
        </View>
        <View style={styles.flex}>
          <Text size="caption" weight="extrabold" color="error" uppercase trackingEm={0.1}>
            Not found
          </Text>
          <Text size="label" weight="semibold">
            {label}
          </Text>
          <Text size="small" weight="semibold" color="muted" style={styles.link}>
            See details
          </Text>
        </View>
      </Press>
      {s.failedName && s.choice === undefined ? (
        <Text size="body" color="inkSoft">
          <Text size="body" weight="semibold">
            {`We couldn't find the ${s.failedName} you chose either.`}
          </Text>{" "}
          Sorry. Please choose again.
          {s.creditKeptCents > 0
            ? ` You'd already used the ${formatRand(s.creditKeptCents)} difference from your wallet, so it's yours to keep and comes off what you choose now.`
            : ""}
        </Text>
      ) : null}
      <Outcome s={s} />
      {choices.length > 0 ? (
        <ChoiceForm number={number} s={s} choices={choices} picked={picked} setPicked={setPicked} onView={setViewing} />
      ) : null}
      <DetailsDrawer
        item={viewing?.item ?? null}
        {...(viewing?.pick && choices.length > 0
          ? {
              action: {
                label: "Choose this one",
                onPress: () => {
                  setPicked(viewing.pick ?? null);
                  setViewing(null);
                },
              },
            }
          : {})}
        onClose={() => setViewing(null)}
      />
    </View>
  );
}

function Outcome({ s }: { s: Shortfall }) {
  if (s.choice === undefined) return null;
  const who = s.chosenBy === "staff" ? "Chosen with our team: " : s.chosenBy === "auto" ? "No answer within 24 hours, so " : "You chose ";
  let text: string;
  if (s.choice === "refund") {
    text =
      s.chosenBy === "auto"
        ? `${who}we're refunding ${formatRand(s.refundCents)}.`
        : `${who}a refund. ${formatRand(s.refundCents)} is owed back to you.`;
    if (s.creditKeptCents > 0) text += ` With the ${formatRand(s.creditKeptCents)} you kept in your wallet, that's the whole item.`;
  } else if (s.choice === "alternative" && s.alternative) {
    text = `${who}${s.alternative.name} instead. It goes in your box${s.creditCents > 0 ? `, and the ${formatRand(s.creditCents)} difference is in your wallet` : ""}.`;
  } else {
    text = s.resolved
      ? `${who}to wait. It's back in stock and goes in your box.`
      : `${who}to wait. We send everything together when it's back.`;
  }
  return (
    <View style={styles.outcome}>
      <Text size="body" color="inkSoft">
        {text}
      </Text>
      {s.choice === "alternative" && s.creditCents > 0 ? (
        <Press accessibilityRole="link" accessibilityLabel="See your wallet" onPress={() => router.push("/account/credits")} hitSlop={8}>
          <Text size="small" weight="bold" style={{ textDecorationLine: "underline" }}>
            See your wallet
          </Text>
        </Press>
      ) : null}
    </View>
  );
}

/** One choice per alternative offered, then waiting and a refund. */
type Pick = { choice: "alternative"; option: ShortfallOption } | { choice: "wait" | "refund" };
const keyOf = (p: Pick) => (p.choice === "alternative" ? `alt:${p.option.variantId}` : p.choice);
const TITLES = { wait: "Wait for it", refund: "Refund this item" } as const;

/**
 * The last check before a choice that can't be changed: exactly what happens. Waiting can still be
 * changed later, so it needs no second step.
 */
function finalCheck(s: Shortfall, p: Pick): { question: string; yes: string } | null {
  if (p.choice !== "alternative") {
    if (p.choice === "wait") return null;
    return {
      question: `Refund ${formatRand(shortfallRefundFor(s, "refund"))} to how you paid? A refund can't be undone.`,
      yes: "Yes, refund it",
    };
  }
  const credit = shortfallCreditFor(s, p.option);
  return {
    question: `Send ${s.qty > 1 ? `${s.qty} × ` : ""}${p.option.name} instead?${credit > 0 ? ` ${formatRand(credit)} goes to your wallet.` : ""} You can't change this afterwards.`,
    yes: "Yes, send it",
  };
}

function detail(s: Shortfall, p: Pick): string {
  if (p.choice === "alternative") {
    return `${formatRand(p.option.unitCents)}${s.qty > 1 ? " each" : ""}. ${creditWords(s, p.option, false)}`;
  }
  if (p.choice === "wait") return "We send everything together when it's back in stock. Your whole order waits.";
  return `${formatRand(shortfallRefundFor(s, "refund"))} back to how you paid. The rest of your order goes ahead.`;
}

/**
 * The wallet line for a cheaper alternative, clear when several are missing: R290 for two bags reads
 * as "R145.00 less each, so R290.00", never a bare total next to a single price.
 */
function creditWords(s: Shortfall, o: ShortfallOption, long: boolean): string {
  const credit = shortfallCreditFor(s, o);
  if (s.creditKeptCents > 0) {
    // The per-unit sum no longer adds up once part of it is already theirs, so say the result.
    return credit > 0
      ? `Nothing to pay, and ${formatRand(credit)} more goes to your wallet.`
      : `Nothing to pay. The difference is the ${formatRand(s.creditKeptCents)} you already have.`;
  }
  if (credit <= 0) return long ? "Same price as what you paid. Nothing more to pay." : "Same price. Nothing to pay.";
  if (s.qty === 1) return `Costs less${long ? " than what you paid" : ""}, so the ${formatRand(credit)} difference goes to your wallet.`;
  const each = formatRand(s.unitPriceCents - o.unitCents);
  return long
    ? `You'd get ${s.qty} of these for the ${s.qty} missing. Each costs ${each} less, so ${formatRand(credit)} goes to your wallet.`
    : `${s.qty} of these. ${each} less each, so ${formatRand(credit)} goes to your wallet.`;
}

/** An alternative, for the drawer: its price and what choosing it means for the wallet. */
function optionItem(s: Shortfall, o: ShortfallOption): DrawerItem {
  return {
    eyebrow: "Instead, we can send",
    name: o.name,
    ...(o.image ? { image: o.image } : {}),
    priceCents: o.unitCents,
    note: creditWords(s, o, true),
    ...(o.details ? { details: o.details } : {}),
  };
}

function ChoiceForm({
  number,
  s,
  choices,
  picked,
  setPicked,
  onView,
}: {
  number: string;
  s: Shortfall;
  choices: ShortfallChoice[];
  picked: string | null;
  setPicked: (key: string) => void;
  onView: (v: { item: DrawerItem; pick: string }) => void;
}) {
  const c = useColors();
  const choose = useChooseShortfall(number);
  const [error, setError] = useState<string | null>(null);
  // A swap or a refund is final, so Confirm first asks "are you sure?" right where the button was.
  const [asking, setAsking] = useState(false);
  const changing = s.choice === "wait";
  const picks: Pick[] = [
    ...(choices.includes("alternative") ? s.options.map((option) => ({ choice: "alternative" as const, option })) : []),
    ...choices.filter((x): x is "wait" | "refund" => x !== "alternative").map((choice) => ({ choice })),
  ];
  const chosen = picks.find((p) => keyOf(p) === picked);
  const check = chosen ? finalCheck(s, chosen) : null;

  function confirm() {
    if (!chosen) return setError("Choose one of the options.");
    if (choose.isPending) return;
    setError(null);
    if (check && !asking) return setAsking(true);
    setAsking(false);
    choose.mutate(
      { shortfall: s.id, choice: chosen.choice, ...(chosen.choice === "alternative" ? { alternative: chosen.option.variantId } : {}) },
      { onError: (e) => setError(e instanceof Error ? e.message : "That didn't go through.") },
    );
  }

  return (
    <View style={styles.form} accessibilityRole="radiogroup" accessibilityLabel={changing ? "Changed your mind?" : "What would you like?"}>
      <Text size="small" weight="semibold" color="muted">
        {changing ? "Changed your mind?" : "What would you like?"}
      </Text>
      {picks.map((p, i) => {
        const key = keyOf(p);
        const on = picked === key;
        const title = p.choice === "alternative" ? p.option.name : TITLES[p.choice];
        const image = p.choice === "alternative" ? p.option.image : undefined;
        const heading =
          p.choice === "alternative" && i === 0
            ? s.options.length === 1
              ? "Instead, we can send"
              : `Instead, we can send one of these ${s.options.length}`
            : p.choice !== "alternative" && picks[i - 1]?.choice === "alternative"
              ? "Or"
              : null;
        return (
          <View key={key} style={styles.pickWrap}>
            {heading ? (
              <Text size="caption" weight="extrabold" color={p.choice === "alternative" ? "pink" : "muted"} uppercase trackingEm={0.1}>
                {heading}
              </Text>
            ) : null}
            <Press
              accessibilityRole="radio"
              accessibilityState={{ checked: on }}
              accessibilityLabel={`${title}. ${detail(s, p)}`}
              onPress={() => {
                setPicked(key);
                setAsking(false);
              }}
              scaleTo={0.99}
              style={[styles.option, on && { backgroundColor: c.pinkTint }]}
            >
              <View style={[styles.radio, { borderColor: on ? c.brand : c.lineStrong }]}>
                {on ? <View style={[styles.radioDot, { backgroundColor: c.brand }]} /> : null}
              </View>
              {p.choice === "alternative" ? (
                <Press
                  accessibilityLabel={`Photos and details of ${p.option.name}`}
                  onPress={() => onView({ item: optionItem(s, p.option), pick: key })}
                  scaleTo={0.96}
                  style={[styles.thumbLg, { backgroundColor: c.tintSand }]}
                >
                  {image?.startsWith("/") ? (
                    <Image
                      source={{ uri: imageUrl(image) }}
                      style={StyleSheet.absoluteFill}
                      contentFit="contain"
                      transition={motion.duration.quick}
                    />
                  ) : null}
                </Press>
              ) : null}
              <View style={styles.flex}>
                <Text size="label" weight="semibold">
                  {title}
                </Text>
                <Text size="body" color="inkSoft">
                  {detail(s, p)}
                </Text>
                {p.choice === "alternative" ? (
                  <Press
                    accessibilityLabel={`See details of ${p.option.name}`}
                    onPress={() => onView({ item: optionItem(s, p.option), pick: key })}
                    hitSlop={8}
                    style={styles.detailsLink}
                  >
                    <Text size="small" weight="bold" style={styles.link}>
                      See details
                    </Text>
                  </Press>
                ) : null}
              </View>
            </Press>
          </View>
        );
      })}
      {asking && check ? (
        // Flat on the page, held by an ink rule: the question, then the two ways out.
        <View style={[styles.check, { borderLeftColor: c.ink }]} accessibilityLiveRegion="polite">
          <Text size="label" weight="semibold">
            {check.question}
          </Text>
          <Button label={choose.isPending ? "Saving…" : check.yes} onPress={confirm} />
          <Button label="Go back" tone="quiet" onPress={() => setAsking(false)} />
        </View>
      ) : (
        <Button label={choose.isPending ? "Saving…" : changing ? "Change my choice" : "Confirm my choice"} onPress={confirm} />
      )}
      {!asking && chosen?.choice === "refund" ? (
        <Text size="small" color="muted" align="center">
          A refund can&rsquo;t be undone.
        </Text>
      ) : null}
      {error ? (
        <Text size="small" weight="semibold" color="error" align="center" accessibilityLiveRegion="polite">
          {error}
        </Text>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  check: { borderLeftWidth: 2, paddingLeft: space[4], gap: space[3] },
  section: { marginTop: space[4], paddingBottom: space[5], borderBottomWidth: StyleSheet.hairlineWidth, gap: space[2] },
  item: { marginTop: space[3], paddingTop: space[4], borderTopWidth: StyleSheet.hairlineWidth, gap: space[1] },
  form: { marginTop: space[2], gap: space[2] },
  pickWrap: { gap: space[1] },
  outcome: { gap: space[1] },
  option: { flexDirection: "row", alignItems: "flex-start", gap: space[3], padding: space[3], borderRadius: radius.card },
  radio: {
    width: space[5],
    height: space[5],
    marginTop: space.half,
    borderRadius: radius.pill,
    borderWidth: 2,
    alignItems: "center",
    justifyContent: "center",
  },
  radioDot: { width: space[2], height: space[2], borderRadius: radius.pill },
  thumbLg: { width: space[16], height: space[16], borderRadius: radius.tile, overflow: "hidden" },
  original: { flexDirection: "row", alignItems: "center", gap: space[3] },
  detailsLink: { alignSelf: "flex-start", marginTop: space[1] },
  link: { textDecorationLine: "underline" },
  thumb: { width: space[12], height: space[12], borderRadius: radius.tile, overflow: "hidden" },
  flex: { flex: 1 },
});
