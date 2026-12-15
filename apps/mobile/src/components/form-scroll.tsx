import { createContext, use, useEffect, useRef, type ComponentRef, type ReactNode } from "react";
import { ScrollView, TextInput, type StyleProp, type ViewStyle } from "react-native";
import { useReducedMotion } from "react-native-reanimated";
import { useKeyboardHeight } from "@/lib/keyboard";
import { control, space } from "@/theme";

/** Called by a field when it takes the focus, so moving between fields with the keyboard up works too. */
const RevealContext = createContext<() => void>(() => {});
export const useRevealField = () => use(RevealContext);

/** Room under the field for what comes next, usually the button that sends the form. */
const ROOM_BELOW = control.button + space[6] * 2;

/**
 * The scrolling body of any screen with something to type into. Apps draw edge to edge, so Android
 * puts the keyboard over the screen instead of shrinking it: this adds that much space to scroll
 * into, and brings the field being typed in, with the button under it, up above the keyboard.
 */
export function FormScroll({
  children,
  style,
  paddingBottom,
}: {
  children: ReactNode;
  style?: StyleProp<ViewStyle>;
  /** Space under the content while the keyboard is away. */
  paddingBottom: number;
}) {
  const keyboard = useKeyboardHeight();
  const reduceMotion = useReducedMotion();
  const scroll = useRef<ComponentRef<typeof ScrollView>>(null);
  const offset = useRef(0);

  const reveal = () => {
    const view = scroll.current;
    const field = TextInput.State.currentlyFocusedInput();
    if (!view || !field || keyboard === 0) return;
    view.getNativeScrollRef()?.measureInWindow((_x, top, _w, height) => {
      field.measureInWindow((_fx, fieldTop, _fw, fieldHeight) => {
        const clear = top + height - keyboard;
        const under = fieldTop + fieldHeight + ROOM_BELOW - clear;
        if (under <= 0) return;
        // On a short screen the field itself matters most: never push it off the top.
        const move = Math.min(under, fieldTop - top - space[8]);
        if (move > 0) scroll.current?.scrollTo({ y: offset.current + move, animated: !reduceMotion });
      });
    });
  };

  const latest = useRef(reveal);
  useEffect(() => {
    latest.current = reveal;
  });
  useEffect(() => {
    if (keyboard === 0) return;
    // Next frame: the extra space below has to be laid out before there's anywhere to scroll to.
    const frame = requestAnimationFrame(() => latest.current());
    return () => cancelAnimationFrame(frame);
  }, [keyboard]);

  return (
    <RevealContext value={() => requestAnimationFrame(() => latest.current())}>
      <ScrollView
        ref={scroll}
        onScroll={(e) => {
          offset.current = e.nativeEvent.contentOffset.y;
        }}
        scrollEventThrottle={16}
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={[style, { paddingBottom: keyboard > 0 ? keyboard + space[6] : paddingBottom }]}
      >
        {children}
      </ScrollView>
    </RevealContext>
  );
}
