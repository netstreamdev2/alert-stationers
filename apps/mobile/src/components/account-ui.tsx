/**
 * The account area's building blocks: tinted stationery cards (each carries its own colour and
 * paper texture, like the store's aisle tiles), grouped menu rows, and an honest "coming" screen for
 * sections still being built. Text on every tint is ink, the pairing checked for contrast.
 */
import { router, type Href } from "expo-router";
import { useId, useState, type ComponentType, type ReactNode } from "react";
import { ScrollView, StyleSheet, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { alpha, icon, radius, space, useColors, useShadow, type Palette } from "@/theme";
import { Label, ScreenHeader } from "./chrome";
import { ChevronRightIcon, type IconProps } from "./icons";
import { PaperTexture, type PaperKind } from "./paper";
import { Press } from "./press";
import { Text } from "./text";

export type CardTone = "paper" | "blush" | "sky" | "sage" | "butter" | "lilac" | "sand";

const toneStyle: Record<CardTone, { bg: keyof Palette; texture: PaperKind }> = {
  paper: { bg: "surface", texture: "dots" },
  blush: { bg: "tintBlush", texture: "dots" },
  sky: { bg: "tintSky", texture: "grid" },
  sage: { bg: "tintSage", texture: "grid" },
  butter: { bg: "tintButter", texture: "ruled" },
  lilac: { bg: "tintLilac", texture: "dots" },
  sand: { bg: "tintSand", texture: "ruled" },
};

/**
 * A card that carries its own colour: a tint, a faint stationery texture that fades out so text
 * stays crisp, a light top edge and a soft shadow, so it reads as a sheet floating on the page.
 */
export function GlassCard({
  children,
  padded = true,
  tone = "paper",
  fill = false,
}: {
  children: ReactNode;
  padded?: boolean;
  tone?: CardTone;
  /** Stretch to the height of its row (e.g. stat tiles side by side). */
  fill?: boolean;
}) {
  const c = useColors();
  const shadow = useShadow();
  const id = useId().replace(/[^a-zA-Z0-9]/g, "");
  const { bg, texture } = toneStyle[tone];
  // The texture is drawn to the card's measured size, so it covers the whole card as it grows.
  const [size, setSize] = useState<{ width: number; height: number } | null>(null);
  return (
    <View
      onLayout={(e) => {
        const { width, height } = e.nativeEvent.layout;
        if (!size || size.width !== width || size.height !== height) setSize({ width, height });
      }}
      style={[styles.card, fill && styles.fill, { backgroundColor: c[bg], borderColor: alpha(c.surface, 0.7), boxShadow: shadow.soft }]}
    >
      {size ? (
        <View pointerEvents="none" style={[StyleSheet.absoluteFill, styles.texture]}>
          <PaperTexture kind={texture} id={`card-${id}`} width={size.width} height={size.height} />
        </View>
      ) : null}
      <View style={padded ? styles.cardPad : undefined}>{children}</View>
    </View>
  );
}

export function MenuGroup({ title, tone, children }: { title: string; tone?: CardTone; children: ReactNode }) {
  return (
    <View style={styles.group}>
      <Label>{title}</Label>
      <GlassCard padded={false} {...(tone ? { tone } : {})}>
        {children}
      </GlassCard>
    </View>
  );
}

export function MenuRow({
  Icon,
  label,
  detail,
  status,
  href,
  onPress,
  last,
}: {
  Icon: ComponentType<IconProps>;
  label: string;
  detail?: string;
  /** A short typographic status, e.g. "Soon". Never a dot or a pill. */
  status?: string;
  href?: Href;
  onPress?: () => void;
  last?: boolean;
}) {
  const c = useColors();
  const divider = !last && { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: alpha(c.ink, 0.1) };
  const body = (
    <>
      <Icon color={href || onPress ? c.ink : c.muted} size={icon.md} />
      <View style={styles.rowText}>
        <Text size="label" weight="semibold" color={href || onPress ? "ink" : "inkSoft"}>
          {label}
        </Text>
        {detail ? (
          <Text size="small" color="muted" numberOfLines={1}>
            {detail}
          </Text>
        ) : null}
      </View>
      {status ? (
        <Text size="caption" weight="semibold" color="muted" uppercase trackingEm={0.1}>
          {status}
        </Text>
      ) : null}
      {href || onPress ? <ChevronRightIcon color={c.muted} size={icon.sm} /> : null}
    </>
  );
  // Rows with nowhere to go yet aren't buttons: no chevron, no press, nothing pretending to work.
  if (!href && !onPress) {
    return (
      <View accessible accessibilityLabel={[label, detail, status].filter(Boolean).join(", ")} style={[styles.row, divider]}>
        {body}
      </View>
    );
  }
  return (
    <Press
      accessibilityRole="button"
      accessibilityLabel={[label, detail, status].filter(Boolean).join(", ")}
      onPress={onPress ?? (() => href && router.push(href))}
      scaleTo={0.985}
      style={[styles.row, divider]}
    >
      {body}
    </Press>
  );
}

/**
 * A section that isn't built yet, said plainly: what it will do, and nothing pretending to work.
 * Policies and contact details are the client's to write; we never invent them.
 */
export function ComingScreen({
  title,
  eyebrow,
  heading,
  accent,
  body,
  points,
  children,
}: {
  title: string;
  eyebrow: string;
  heading: string;
  accent: string;
  body: string;
  points?: string[];
  children?: ReactNode;
}) {
  const insets = useSafeAreaInsets();
  return (
    <View style={styles.screen}>
      <ScreenHeader title={title} back />
      <ScrollView contentContainerStyle={[styles.content, { paddingBottom: insets.bottom + space[10] }]}>
        <GlassCard tone="blush">
          <Label>{eyebrow}</Label>
          <Text size="hero" weight="extrabold" display accessibilityRole="header" style={styles.heading}>
            {heading}{" "}
            <Text accent size="hero" color="pink">
              {accent}
            </Text>
          </Text>
          <Text size="bodyLg" color="inkSoft">
            {body}
          </Text>
        </GlassCard>
        {points?.length ? (
          <GlassCard>
            <Text size="caption" weight="semibold" color="muted" uppercase trackingEm={0.1}>
              Coming in this section
            </Text>
            {points.map((point) => (
              <View key={point} style={styles.point}>
                <Text size="body" color="pink" weight="bold">
                  —
                </Text>
                <Text size="body" color="inkSoft" style={styles.flex}>
                  {point}
                </Text>
              </View>
            ))}
          </GlassCard>
        ) : null}
        {children}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  flex: { flex: 1 },
  content: { paddingHorizontal: space[5], gap: space[4] },
  heading: { marginTop: space[2], marginBottom: space[2] },
  card: { borderRadius: radius.card, overflow: "hidden", borderWidth: StyleSheet.hairlineWidth },
  fill: { flex: 1 },
  // Faint enough across the whole card that text always reads first.
  texture: { opacity: 0.55 },
  cardPad: { padding: space[5], gap: space[2] },
  group: { gap: space[3] },
  row: { flexDirection: "row", alignItems: "center", gap: space[4], paddingHorizontal: space[5], paddingVertical: space[4] },
  rowText: { flex: 1, gap: space.half },
  point: { flexDirection: "row", gap: space[3], marginTop: space[2] },
});
