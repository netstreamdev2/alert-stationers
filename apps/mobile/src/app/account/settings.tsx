import { toLocalPhone } from "@alert/core/orders";
import { formatDateTimeSA } from "@alert/core/time";
import { router } from "expo-router";
import { useState } from "react";
import { KeyboardAvoidingView, Platform, ScrollView, StyleSheet, Switch, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { GlassCard, MenuGroup, MenuRow } from "@/components/account-ui";
import { Button, Label, LoadingState, ScreenHeader } from "@/components/chrome";
import { Field } from "@/components/field";
import { DocumentIcon, ShieldLockIcon } from "@/components/icons";
import { Text } from "@/components/text";
import { useAccount } from "@/lib/account";
import { useProfile, useSaveProfile, type Profile } from "@/lib/profile";
import { alpha, space, useColors } from "@/theme";

/** The shopper's own details, saved to their profile. Marketing consent is opt-in and dated (POPIA). */
export default function AccountSettings() {
  const { account } = useAccount();
  const profile = useProfile();
  if (!account || !profile.data) return <LoadingState label="Loading your details" />;
  // The form starts from the saved profile; it remounts if a different account loads.
  return <SettingsForm key={account.id} email={account.email} profile={profile.data} />;
}

function SettingsForm({ email, profile }: { email: string; profile: Profile }) {
  const c = useColors();
  const insets = useSafeAreaInsets();
  const save = useSaveProfile();
  const [fullName, setFullName] = useState(profile.fullName ?? "");
  const [phone, setPhone] = useState(toLocalPhone(profile.phone));
  const [marketing, setMarketing] = useState(profile.marketingConsent);
  const [message, setMessage] = useState<{ text: string; error: boolean } | null>(null);

  async function onSave() {
    setMessage(null);
    try {
      await save.mutateAsync({ fullName, phone, marketingConsent: marketing, consentChanged: marketing !== profile.marketingConsent });
      setMessage({ text: "Saved.", error: false });
    } catch (e) {
      setMessage({ text: e instanceof Error ? e.message : "Couldn't save.", error: true });
    }
  }

  return (
    <KeyboardAvoidingView style={styles.screen} behavior={Platform.OS === "ios" ? "padding" : undefined}>
      <ScreenHeader title="Account settings" back />
      <ScrollView contentContainerStyle={[styles.content, { paddingBottom: insets.bottom + space[10] }]} keyboardShouldPersistTaps="handled">
        <View style={styles.group}>
          <Label>Your details</Label>
          <GlassCard>
            <Field label="Full name" value={fullName} onChangeText={setFullName} autoComplete="name" textContentType="name" />
            <Field label="Mobile number" value={phone} onChangeText={setPhone} keyboardType="phone-pad" autoComplete="tel" hint="For delivery and collection updates" />
            <View style={styles.readonly}>
              <Text size="small" weight="semibold">
                Email
              </Text>
              <Text size="bodyLg" color="inkSoft">
                {email}
              </Text>
              <Text size="caption" color="muted">
                You sign in with this email. Changing it comes later.
              </Text>
            </View>
          </GlassCard>
        </View>

        <View style={styles.group}>
          <Label>Marketing</Label>
          <GlassCard>
            <View style={styles.switchRow}>
              <View style={styles.flex}>
                <Text size="label" weight="semibold">
                  Specials and school-list reminders
                </Text>
                <Text size="small" color="muted">
                  Off unless you switch it on. You can change your mind any time.
                </Text>
              </View>
              <Switch
                value={marketing}
                onValueChange={setMarketing}
                accessibilityLabel="Specials and school-list reminders"
                trackColor={{ false: c.lineStrong, true: c.brand }}
                thumbColor={c.surface}
                ios_backgroundColor={c.lineStrong}
              />
            </View>
            {profile.marketingConsentAt ? (
              <Text size="caption" color="muted">{`Last changed ${formatDateTimeSA(profile.marketingConsentAt)}`}</Text>
            ) : null}
          </GlassCard>
        </View>

        {message ? (
          <Text size="body" weight="semibold" color={message.error ? "error" : "success"} accessibilityLiveRegion="polite" align="center">
            {message.text}
          </Text>
        ) : null}
        <Button label={save.isPending ? "Saving…" : "Save changes"} onPress={() => void onSave()} />

        <MenuGroup title="Security and privacy">
          <MenuRow Icon={ShieldLockIcon} label="Two-step sign-in" detail="Optional extra code from an authenticator app" status="Soon" />
          <MenuRow
            Icon={DocumentIcon}
            label="Your information"
            detail="What we keep, and asking for a copy or deletion"
            onPress={() => router.push({ pathname: "/legal/[doc]", params: { doc: "privacy" } })}
            last
          />
        </MenuGroup>

        <View style={[styles.note, { borderColor: alpha(c.ink, 0.12) }]}>
          <Text size="small" color="muted">
            Deleting your account: under POPIA you can ask for your information to be deleted. A way to do it yourself, right here, is coming.
          </Text>
        </View>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  flex: { flex: 1, gap: space.half },
  content: { paddingHorizontal: space[5], gap: space[5] },
  group: { gap: space[3] },
  readonly: { gap: space[1] },
  switchRow: { flexDirection: "row", alignItems: "center", gap: space[4] },
  note: { borderWidth: StyleSheet.hairlineWidth, borderRadius: space[4], padding: space[4] },
});
