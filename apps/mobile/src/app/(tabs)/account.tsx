import { formatRand } from "@alert/core/money";
import { STATUS_LABELS, orderProgress } from "@alert/core/orders";
import Constants from "expo-constants";
import { router, useFocusEffect, type Href } from "expo-router";
import { useCallback } from "react";
import { ScrollView, StyleSheet, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { GlassCard, MenuGroup, MenuRow, type CardTone } from "@/components/account-ui";
import { Button, LoadingState } from "@/components/chrome";
import {
  BellIcon,
  DocumentIcon,
  HelpIcon,
  InvoiceIcon,
  LogOutIcon,
  MapPinIcon,
  PackageIcon,
  RefundIcon,
  ReturnIcon,
  ScanIcon,
  SettingsIcon,
  ShieldLockIcon,
  SmartphoneIcon,
} from "@/components/icons";
import { Glass, GlassScreen } from "@/components/glass";
import { Press } from "@/components/press";
import { useTabBarClearance } from "@/components/tab-bar";
import { Text } from "@/components/text";
import { useAccount, useSignOut } from "@/lib/account";
import { useMyOrders } from "@/lib/orders";
import { useIsStaff } from "@/lib/picking";
import { displayName, useProfile } from "@/lib/profile";
import { useNow } from "@/lib/use-now";
import { useAlerts } from "@/lib/alerts";
import { useWallet } from "@/lib/wallet";
import { font, icon, radius, space, useColors } from "@/theme";

const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];

function Stat({ value, label, tone }: { value: string; label: string; tone: CardTone }) {
  return (
    <View style={styles.stat}>
      <GlassCard tone={tone} fill>
        <Text size="heading" weight="extrabold" display numeric numberOfLines={1} adjustsFontSizeToFit>
          {value}
        </Text>
        <Text size="caption" weight="semibold" color="muted" uppercase trackingEm={0.08}>
          {label}
        </Text>
      </GlassCard>
    </View>
  );
}

export default function Account() {
  const c = useColors();
  const insets = useSafeAreaInsets();
  const clearance = useTabBarClearance();
  const { account, ready } = useAccount();
  const profile = useProfile();
  const orders = useMyOrders(Boolean(account));
  const wallet = useWallet(Boolean(account));
  const walletCents = wallet.data?.balanceCents ?? 0;
  // The tab stays mounted between visits, so coming back to it reads the wallet again.
  const refetchWallet = wallet.refetch;
  useFocusEffect(
    useCallback(() => {
      if (account) void refetchWallet();
    }, [account, refetchWallet]),
  );
  const alerts = useAlerts(Boolean(account));
  const unreadAlerts = (alerts.data ?? []).filter((a) => !a.read).length;
  const latestAlert = alerts.data?.[0];
  const staff = useIsStaff(Boolean(account));
  const signOut = useSignOut();
  const now = useNow();

  if (!ready) return <LoadingState label="Loading your account" />;

  // Personal sections need an account; guests are taken to sign in and brought back here.
  const gate = (href: Href): Href => (account ? href : "/sign-in?next=/account");
  const list = orders.data ?? [];
  const latest = list[0];
  const inProgress = list.filter((o) => o.paidAt && !orderProgress(o, now).final).length;
  const name = account ? displayName(profile.data?.fullName, account.email) : null;
  const since = account ? new Date(account.createdAt) : null;

  return (
    <GlassScreen
      overlay={
        // Frosted strip under the status bar, so content never runs into the clock.
        <View pointerEvents="none" style={[styles.statusBar, { height: insets.top }]}>
          <Glass style={StyleSheet.absoluteFill} />
        </View>
      }
    >
      <ScrollView
        contentContainerStyle={{ paddingTop: insets.top + space[4], paddingHorizontal: space[5], paddingBottom: clearance, gap: space[6] }}
      >
        <Text size="hero" weight="extrabold" display accessibilityRole="header">
          Account
        </Text>

        {account ? (
          <GlassCard tone="lilac">
            <View style={styles.profile}>
              <View style={[styles.monogram, { backgroundColor: c.brand }]} accessible={false}>
                <Text accent size="hero" color="onBrand" style={styles.initial}>
                  {(name ?? "?").charAt(0).toUpperCase()}
                </Text>
              </View>
              <View style={styles.flex}>
                <Text size="title" weight="extrabold" display numberOfLines={1}>
                  {profile.data?.fullName ?? name}
                </Text>
                <Text size="small" color="muted" numberOfLines={1}>
                  {account.email}
                </Text>
                {since ? (
                  <Text
                    size="caption"
                    color="muted"
                    numberOfLines={1}
                  >{`Member since ${MONTHS[since.getMonth()]?.slice(0, 3)} ${since.getFullYear()}`}</Text>
                ) : null}
              </View>
              <Press
                accessibilityLabel="Edit your details"
                onPress={() => router.push("/account/settings")}
                scaleTo={0.95}
                style={styles.edit}
              >
                <Text size="small" weight="bold" color="pink">
                  Edit
                </Text>
              </Press>
            </View>
            {!profile.data?.fullName ? (
              <Press
                accessibilityLabel="Add your name"
                onPress={() => router.push("/account/settings")}
                style={[styles.nudge, { borderTopColor: c.line }]}
              >
                <Text size="small" color="inkSoft">
                  Add your name, so your orders and collections are under it.
                </Text>
              </Press>
            ) : null}
          </GlassCard>
        ) : (
          <GlassCard tone="blush">
            <Text size="caption" weight="semibold" color="pink" uppercase trackingEm={0.12}>
              Your account
            </Text>
            <Text size="hero" weight="extrabold" display style={styles.pitch}>
              Track orders,{" "}
              <Text accent size="hero" color="pink">
                ask for returns.
              </Text>
            </Text>
            <Text size="bodyLg" color="inkSoft">
              Sign in with a code we email you. No password, and your bag comes with you.
            </Text>
            <View style={styles.cta}>
              <Button label="Sign in" onPress={() => router.push("/sign-in?next=/account")} />
            </View>
          </GlassCard>
        )}

        {staff.data ? (
          // Staff only. The database still checks the role and the authenticator code on every scan.
          <Press accessibilityLabel="Pick orders, for staff" onPress={() => router.push("/pick")} scaleTo={0.985}>
            <View style={[styles.staff, { backgroundColor: c.ink }]}>
              <View style={styles.flex}>
                <Text size="caption" weight="extrabold" color="pinkBright" uppercase trackingEm={0.14}>
                  Staff
                </Text>
                <Text size="heading" weight="extrabold" display color="paper">
                  Pick orders
                </Text>
                <Text size="small" color="paper">
                  Scan items off the shelf into the box
                </Text>
              </View>
              <ScanIcon color={c.paper} size={icon.xl} />
            </View>
          </Press>
        ) : null}

        {account ? (
          <View style={styles.stats}>
            <Stat value={String(list.length)} label="Orders" tone="sky" />
            <Stat value={String(inProgress)} label="Active" tone="sage" />
            <Stat value={formatRand(walletCents)} label="Wallet" tone="butter" />
          </View>
        ) : null}

        {latest ? (
          <Press
            accessibilityLabel={`Latest order ${latest.id}, ${STATUS_LABELS[orderProgress(latest, now).status]}`}
            onPress={() => router.push({ pathname: "/orders/[number]", params: { number: latest.id } })}
            scaleTo={0.985}
          >
            <GlassCard>
              {(() => {
                const progress = orderProgress(latest, now);
                const done = progress.steps.filter((s) => s.done).length;
                return (
                  <>
                    <View style={styles.rowBetween}>
                      <Text size="caption" weight="semibold" color="muted" uppercase trackingEm={0.1}>
                        Latest order
                      </Text>
                      <Text size="small" weight="bold" numeric>
                        {latest.id}
                      </Text>
                    </View>
                    <Text size="heading" weight="extrabold" display>
                      {STATUS_LABELS[progress.status]}
                    </Text>
                    <View style={[styles.track, { backgroundColor: c.line }]}>
                      <View
                        style={[
                          styles.trackFill,
                          { backgroundColor: c.brand, width: `${Math.max(6, (done / progress.steps.length) * 100)}%` },
                        ]}
                      />
                    </View>
                    <Text
                      size="small"
                      color="muted"
                    >{`${latest.lines.reduce((n, l) => n + l.qty, 0)} items · ${formatRand(latest.totalCents)} · ${latest.method === "collect" ? "Collect in store" : "Courier"}`}</Text>
                  </>
                );
              })()}
            </GlassCard>
          </Press>
        ) : null}

        <MenuGroup title="Shopping" tone="blush">
          <MenuRow
            Icon={BellIcon}
            label="Alerts"
            detail={
              !account
                ? "Order updates, and anything that needs you"
                : unreadAlerts > 0
                  ? `${unreadAlerts} new · ${latestAlert?.title ?? ""}`
                  : (latestAlert?.title ?? "Nothing yet")
            }
            href={gate("/alerts")}
          />
          <MenuRow
            Icon={PackageIcon}
            label="Orders"
            detail={account ? `${list.length} ${list.length === 1 ? "order" : "orders"}` : "Track every order"}
            href={gate("/account/orders")}
          />
          <MenuRow Icon={ReturnIcon} label="Returns" detail="Send something back" href={gate("/account/returns")} />
          <MenuRow Icon={InvoiceIcon} label="Invoices" detail="Proof of purchase for every order" href={gate("/account/invoices")} />
          <MenuRow
            Icon={RefundIcon}
            label="Wallet"
            detail={
              account
                ? walletCents > 0
                  ? `${formatRand(walletCents)} in your wallet`
                  : "Nothing in it right now"
                : "Money from swapped items"
            }
            href={gate("/account/credits")}
            last
          />
        </MenuGroup>

        <MenuGroup title="You" tone="sky">
          <MenuRow Icon={MapPinIcon} label="Address book" detail="Delivery addresses" href={gate("/account/addresses")} />
          <MenuRow
            Icon={SettingsIcon}
            label="Account settings"
            detail={account ? (profile.data?.phone ? "Name, mobile, marketing" : "Add your mobile number") : "Name, mobile, marketing"}
            href={gate("/account/settings")}
          />
          <MenuRow Icon={SmartphoneIcon} label="App settings" detail="Notifications, appearance, about" href="/account/app-settings" last />
        </MenuGroup>

        <MenuGroup title="Help" tone="sage">
          <MenuRow Icon={HelpIcon} label="Help & support" detail="Answers, and how to reach the store" href="/account/help" />
          <MenuRow Icon={DocumentIcon} label="Terms of use" href={{ pathname: "/legal/[doc]", params: { doc: "terms" } }} />
          <MenuRow
            Icon={ShieldLockIcon}
            label="Privacy"
            detail="What we keep, and your rights"
            href={{ pathname: "/legal/[doc]", params: { doc: "privacy" } }}
          />
          <MenuRow
            Icon={ReturnIcon}
            label="Returns & refunds policy"
            href={{ pathname: "/legal/[doc]", params: { doc: "refunds" } }}
            last
          />
        </MenuGroup>

        {account ? (
          <GlassCard padded={false}>
            <MenuRow
              Icon={LogOutIcon}
              label="Sign out"
              detail="Your orders stay safe in your account"
              onPress={() => void signOut()}
              last
            />
          </GlassCard>
        ) : null}

        <Text
          size="caption"
          color="muted"
          align="center"
        >{`Alert Stationers app · version ${Constants.expoConfig?.version ?? "dev"}`}</Text>
      </ScrollView>
    </GlassScreen>
  );
}

const styles = StyleSheet.create({
  statusBar: { position: "absolute", top: 0, left: 0, right: 0 },
  flex: { flex: 1, gap: space.half },
  profile: { flexDirection: "row", alignItems: "center", gap: space[4] },
  staff: { flexDirection: "row", alignItems: "center", gap: space[4], borderRadius: radius.card, padding: space[5] },
  monogram: { width: space[16], height: space[16], borderRadius: radius.pill, alignItems: "center", justifyContent: "center" },
  initial: { fontFamily: font.accent, lineHeight: space[10] },
  edit: { paddingVertical: space[2], paddingHorizontal: space[2] },
  nudge: { marginTop: space[3], paddingTop: space[3], borderTopWidth: StyleSheet.hairlineWidth },
  pitch: { marginTop: space[1] },
  cta: { marginTop: space[3], alignItems: "flex-start" },
  stats: { flexDirection: "row", alignItems: "stretch", gap: space[3] },
  stat: { flex: 1 },
  rowBetween: { flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
  track: { height: space[1] + space.half, borderRadius: radius.pill, overflow: "hidden", marginVertical: space[1] },
  trackFill: { height: "100%", borderRadius: radius.pill },
});
