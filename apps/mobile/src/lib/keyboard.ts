import { useEffect, useState } from "react";
import { Keyboard, Platform } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

/**
 * How much of the bottom of the screen the on-screen keyboard covers, in points; 0 while it's
 * hidden. Apps draw edge to edge now, so Android no longer shrinks the screen when the keyboard
 * opens: a screen with a field makes room itself (forms use components/form-scroll).
 */
export function useKeyboardHeight(): number {
  const insets = useSafeAreaInsets();
  const [height, setHeight] = useState(0);
  useEffect(() => {
    const ios = Platform.OS === "ios";
    const show = Keyboard.addListener(ios ? "keyboardWillShow" : "keyboardDidShow", (e) => setHeight(e.endCoordinates.height));
    const hide = Keyboard.addListener(ios ? "keyboardWillHide" : "keyboardDidHide", () => setHeight(0));
    return () => {
      show.remove();
      hide.remove();
    };
  }, []);
  if (height === 0) return 0;
  // Android reports the keyboard without the back/home bar under it; that bar covers the app too.
  return Platform.OS === "android" ? height + insets.bottom : height;
}
