import { router, useLocalSearchParams } from "expo-router";
import { useState } from "react";
import { StyleSheet, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Button, Label, ScreenHeader } from "@/components/chrome";
import { FormScroll } from "@/components/form-scroll";
import { Field } from "@/components/field";
import { SocialSignIn } from "@/components/social-sign-in";
import { Press } from "@/components/press";
import { Text } from "@/components/text";
import { startSignIn, useFinishSignIn, useGoogleSignIn, type PendingSignIn } from "@/lib/account";
import { isPickerApp } from "@/lib/variant";
import { space, useColors } from "@/theme";

/** Where to go after signing in: only screens in this app. */
const APP_PATHS = new Set(["/checkout", "/account", "/bag", "/wishlist", "/pick"]);

export default function SignIn() {
  const insets = useSafeAreaInsets();
  const params = useLocalSearchParams<{ next?: string }>();
  const next = params.next && APP_PATHS.has(params.next) ? params.next : isPickerApp ? "/pick" : "/account";
  const finish = useFinishSignIn();
  const googleSignIn = useGoogleSignIn();
  const c = useColors();
  const [email, setEmail] = useState("");
  const [code, setCode] = useState("");
  const [pending, setPending] = useState<PendingSignIn | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function send() {
    setBusy(true);
    setError(null);
    const result = await startSignIn(email);
    setBusy(false);
    if (result.ok) setPending(result.value);
    else setError(result.error);
  }

  async function google() {
    setBusy(true);
    setError(null);
    const result = await googleSignIn();
    setBusy(false);
    if (result.ok) router.dismissTo(next as "/checkout");
    else if (result.error) setError(result.error);
  }

  async function verify() {
    if (!pending) return;
    setBusy(true);
    setError(null);
    const result = await finish(pending, code);
    setBusy(false);
    if (!result.ok) {
      setError(result.error);
      return;
    }
    router.dismissTo(next as "/checkout");
  }

  return (
    <View style={styles.screen}>
      <ScreenHeader title="Sign in" back />
      <FormScroll style={styles.body} paddingBottom={insets.bottom + space[8]}>
        <Label>{isPickerApp ? "Staff" : "Your account"}</Label>
        <Text size="hero" weight="extrabold" display accessibilityRole="header">
          Sign in{" "}
          <Text accent size="hero" color="pink">
            in a tap.
          </Text>
        </Text>
        <Text size="bodyLg" color="inkSoft">
          {isPickerApp
            ? "We'll email you a code. Use the address the store has on its staff list, then your authenticator code."
            : "No password to remember. We'll email you a code once, and you stay signed in on this phone until you sign out. Your bag comes with you."}
        </Text>

        {pending ? (
          <View style={styles.form}>
            <Text size="body" color="inkSoft" accessibilityLiveRegion="polite">
              We&rsquo;ve sent a code to{" "}
              <Text size="body" weight="bold">
                {pending.email}
              </Text>
              . It can take a minute to arrive.
            </Text>
            <Field
              label="Code"
              value={code}
              onChangeText={(v) => setCode(v.replace(/\D/g, "").slice(0, 10))}
              keyboardType="number-pad"
              textContentType="oneTimeCode"
              autoComplete="one-time-code"
              autoFocus
              error={error ?? undefined}
            />
            <Button label={busy ? "Checking…" : "Sign in"} onPress={() => void verify()} />
            <Press
              accessibilityLabel="Use a different email"
              onPress={() => {
                setPending(null);
                setCode("");
                setError(null);
              }}
              style={styles.link}
            >
              <Text size="small" weight="semibold" color="muted">
                Use a different email
              </Text>
            </Press>
          </View>
        ) : (
          <View style={styles.form}>
            {isPickerApp ? null : (
              <>
                <SocialSignIn onGoogle={() => void google()} busy={busy} />
                <View style={styles.or} accessible={false} importantForAccessibility="no-hide-descendants">
                  <View style={[styles.rule, { backgroundColor: c.line }]} />
                  <Text size="caption" weight="semibold" color="muted">
                    OR
                  </Text>
                  <View style={[styles.rule, { backgroundColor: c.line }]} />
                </View>
              </>
            )}
            <Field
              label="Email"
              value={email}
              onChangeText={setEmail}
              keyboardType="email-address"
              textContentType="emailAddress"
              autoComplete="email"
              autoCapitalize="none"
              autoCorrect={false}
              error={error ?? undefined}
            />
            <Button label={busy ? "Sending…" : "Email me a code"} onPress={() => void send()} />
            {isPickerApp ? null : (
              <Text size="caption" color="muted" align="center">
                We only use your email for your account and orders unless you say otherwise.
              </Text>
            )}
          </View>
        )}
      </FormScroll>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  body: { paddingHorizontal: space[5], gap: space[3] },
  form: { marginTop: space[4], gap: space[4] },
  link: { alignSelf: "center", paddingVertical: space[2] },
  or: { flexDirection: "row", alignItems: "center", gap: space[3] },
  rule: { flex: 1, height: StyleSheet.hairlineWidth },
});
