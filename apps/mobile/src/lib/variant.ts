/**
 * Which app this is. One codebase builds two: the shop (which has the picker inside it for staff),
 * and Alert Picker, which opens straight into picking and is meant for the store's own handhelds.
 * Set at build time by APP_VARIANT in app.config.ts.
 */
import Constants from "expo-constants";

export const isPickerApp: boolean = Constants.expoConfig?.extra?.variant === "picker";
