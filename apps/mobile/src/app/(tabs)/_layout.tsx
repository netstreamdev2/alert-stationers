import { Redirect } from "expo-router";
import { Tabs } from "expo-router/js-tabs";
import { TabBar } from "@/components/tab-bar";
import { isPickerApp } from "@/lib/variant";
import { useColors } from "@/theme";

export default function TabsLayout() {
  const c = useColors();
  // Alert Picker has no shop: it opens on the orders to pack.
  if (isPickerApp) return <Redirect href="/pick" />;
  return (
    <Tabs
      tabBar={(props) => <TabBar {...props} />}
      screenOptions={{ headerShown: false, sceneStyle: { backgroundColor: c.paper }, animation: "fade" }}
    >
      <Tabs.Screen name="index" options={{ title: "Home" }} />
      <Tabs.Screen name="shop" options={{ title: "Shop" }} />
      <Tabs.Screen name="bag" options={{ title: "Bag" }} />
      <Tabs.Screen name="account" options={{ title: "Account" }} />
    </Tabs>
  );
}
