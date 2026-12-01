import { Fraunces_500Medium_Italic } from "@expo-google-fonts/fraunces/500Medium_Italic";
import { PlusJakartaSans_400Regular } from "@expo-google-fonts/plus-jakarta-sans/400Regular";
import { PlusJakartaSans_500Medium } from "@expo-google-fonts/plus-jakarta-sans/500Medium";
import { PlusJakartaSans_600SemiBold } from "@expo-google-fonts/plus-jakarta-sans/600SemiBold";
import { PlusJakartaSans_700Bold } from "@expo-google-fonts/plus-jakarta-sans/700Bold";
import { PlusJakartaSans_800ExtraBold } from "@expo-google-fonts/plus-jakarta-sans/800ExtraBold";
import { PlusJakartaSans_800ExtraBold_Italic } from "@expo-google-fonts/plus-jakarta-sans/800ExtraBold_Italic";
import { useFonts } from "expo-font";
import { DarkTheme, DefaultTheme, Stack, ThemeProvider } from "expo-router";
import * as SplashScreen from "expo-splash-screen";
import { StatusBar } from "expo-status-bar";
import { useEffect } from "react";
import { GestureHandlerRootView } from "react-native-gesture-handler";
import { useBagSync } from "@/lib/bag";
import { QueryProvider } from "@/lib/query";
import { useColors, useIsDark } from "@/theme";

void SplashScreen.preventAutoHideAsync();

/** Keeps the bag live: a change made anywhere (another device, the website) shows here. */
function BagSync() {
  useBagSync();
  return null;
}

export default function RootLayout() {
  const [loaded, error] = useFonts({
    PlusJakartaSans_400Regular,
    PlusJakartaSans_500Medium,
    PlusJakartaSans_600SemiBold,
    PlusJakartaSans_700Bold,
    PlusJakartaSans_800ExtraBold,
    PlusJakartaSans_800ExtraBold_Italic,
    Fraunces_500Medium_Italic,
  });
  const c = useColors();
  const dark = useIsDark();

  useEffect(() => {
    // A font that fails to load falls back to the system face: never block the shop on it.
    if (loaded || error) void SplashScreen.hideAsync();
  }, [loaded, error]);

  if (!loaded && !error) return null;

  const base = dark ? DarkTheme : DefaultTheme;
  const theme = {
    ...base,
    colors: { ...base.colors, background: c.paper, card: c.paper, text: c.ink, border: c.line, primary: c.pink, notification: c.brand },
  };

  return (
    <GestureHandlerRootView style={{ flex: 1, backgroundColor: c.paper }}>
      <QueryProvider>
        <BagSync />
        <ThemeProvider value={theme}>
          <StatusBar style={dark ? "light" : "dark"} />
          <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: c.paper }, animation: "default" }}>
            <Stack.Screen name="(tabs)" />
            <Stack.Screen name="scan" options={{ presentation: "modal", animation: "slide_from_bottom" }} />
          </Stack>
        </ThemeProvider>
      </QueryProvider>
    </GestureHandlerRootView>
  );
}
