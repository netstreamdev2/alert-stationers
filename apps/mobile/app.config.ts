import type { ConfigContext, ExpoConfig } from "expo/config";
import { AndroidConfig, withAndroidStyles } from "expo/config-plugins";

/** On devices with back/home buttons, Android paints a pale strip behind them. The app's paper goes there instead. */
function withClearNavigationBar(config: ExpoConfig): ExpoConfig {
  return withAndroidStyles(config, (c) => {
    c.modResults = AndroidConfig.Styles.assignStylesValue(c.modResults, {
      add: true,
      parent: AndroidConfig.Styles.getAppThemeGroup(),
      name: "android:enforceNavigationBarContrast",
      value: "false",
      targetApi: "29",
    });
    return c;
  });
}

/**
 * app.json is the shop app. APP_VARIANT=picker turns the same code into Alert Picker: its own name,
 * icon background and Android ID, so both can sit on one device, and fewer permissions.
 */
export default ({ config }: ConfigContext): ExpoConfig => {
  const shop = config as ExpoConfig;
  const variant = process.env.APP_VARIANT ?? "shop";
  if (variant === "shop") return withClearNavigationBar({ ...shop, extra: { ...shop.extra, variant } });
  if (variant !== "picker") throw new Error(`APP_VARIANT must be "shop" or "picker", not "${variant}"`);

  return withClearNavigationBar({
    ...shop,
    name: "Alert Picker",
    scheme: "alertpicker",
    extra: { ...shop.extra, variant },
    android: {
      ...shop.android,
      package: "com.alertstationers.picker",
      // Ink behind the badge instead of paper, to tell the two apart at a glance.
      adaptiveIcon: { ...shop.android?.adaptiveIcon, backgroundColor: "#151214" },
      // Picking never needs to know where the device is.
      blockedPermissions: [
        "android.permission.ACCESS_FINE_LOCATION",
        "android.permission.ACCESS_COARSE_LOCATION",
        "android.permission.SYSTEM_ALERT_WINDOW",
      ],
    },
  });
};
