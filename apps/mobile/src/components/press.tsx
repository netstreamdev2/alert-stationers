import * as Haptics from "expo-haptics";
import type { ReactNode } from "react";
import { Pressable, type PressableProps, type StyleProp, type ViewStyle } from "react-native";
import Animated, { useAnimatedStyle, useReducedMotion, useSharedValue, withSpring } from "react-native-reanimated";
import { motion } from "@/theme";

const AnimatedPressable = Animated.createAnimatedComponent(Pressable);

export type PressProps = Omit<PressableProps, "style" | "children"> & {
  style?: StyleProp<ViewStyle>;
  children?: ReactNode;
  /** Every control needs a spoken name. */
  accessibilityLabel: string;
  /** How far it shrinks when pressed; defaults to the motion token. */
  scaleTo?: number;
  /** A light tap of haptic feedback, for actions that change something. */
  haptic?: boolean;
};

/** A pressable that springs down under the finger. Still when reduce motion is on. */
export function Press({ style, children, scaleTo = motion.pressScale, haptic, onPressIn, onPressOut, onPress, accessibilityRole = "button", ...rest }: PressProps) {
  const reduceMotion = useReducedMotion();
  const scale = useSharedValue(1);
  const animated = useAnimatedStyle(() => ({ transform: [{ scale: scale.get() }] }));

  return (
    <AnimatedPressable
      accessibilityRole={accessibilityRole}
      hitSlop={6}
      onPressIn={(e) => {
        if (!reduceMotion) scale.set(withSpring(scaleTo, motion.spring.press));
        onPressIn?.(e);
      }}
      onPressOut={(e) => {
        if (!reduceMotion) scale.set(withSpring(1, motion.spring.settle));
        onPressOut?.(e);
      }}
      onPress={(e) => {
        if (haptic) void Haptics.selectionAsync();
        onPress?.(e);
      }}
      style={[style, animated]}
      {...rest}
    >
      {children}
    </AnimatedPressable>
  );
}
