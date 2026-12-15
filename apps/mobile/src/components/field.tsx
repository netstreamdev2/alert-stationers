import { StyleSheet, TextInput, View, type TextInputProps } from "react-native";
import { control, font, radius, space, type, useColors } from "@/theme";
import { useRevealField } from "./form-scroll";
import { Text } from "./text";

/** A labelled text input with an inline error, in the app's shared style. */
export function Field({ label, error, hint, ...input }: TextInputProps & { label: string; error?: string | undefined; hint?: string }) {
  const c = useColors();
  const reveal = useRevealField();
  return (
    <View style={styles.wrap}>
      <Text size="small" weight="semibold">
        {label}
      </Text>
      <TextInput
        accessibilityLabel={label}
        placeholderTextColor={c.muted}
        selectionColor={c.pink}
        {...input}
        onFocus={(e) => {
          reveal();
          input.onFocus?.(e);
        }}
        style={[styles.input, { color: c.ink, backgroundColor: c.surface, borderColor: error ? c.error : c.lineStrong }, input.style]}
      />
      {hint && !error ? (
        <Text size="caption" color="muted">
          {hint}
        </Text>
      ) : null}
      {error ? (
        <Text size="caption" weight="semibold" color="error" accessibilityLiveRegion="polite">
          {error}
        </Text>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: space[1] + space.half },
  input: {
    height: control.field,
    borderRadius: radius.field,
    borderWidth: 1,
    paddingHorizontal: space[4],
    fontFamily: font.medium,
    fontSize: type.lead.size,
  },
});
