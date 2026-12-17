/**
 * INTERIM icons, the same drawings as the web store's (24px grid, 1.75 stroke, round
 * caps). Astra's production set replaces these one-for-one by name.
 */
import type { ReactNode } from "react";
import Svg, { Circle, Path, Rect } from "react-native-svg";

export type IconProps = { size?: number; color: string; strokeWidth?: number };

function Icon({ size = 24, color, strokeWidth = 1.75, children }: IconProps & { children: ReactNode }) {
  return (
    <Svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke={color}
      strokeWidth={strokeWidth}
      strokeLinecap="round"
      strokeLinejoin="round"
      accessible={false}
      importantForAccessibility="no-hide-descendants"
    >
      {children}
    </Svg>
  );
}

export const SearchIcon = (p: IconProps) => (
  <Icon {...p}>
    <Circle cx="11" cy="11" r="6.5" />
    <Path d="m20 20-4.4-4.4" />
  </Icon>
);

export const BagIcon = (p: IconProps) => (
  <Icon {...p}>
    <Path d="M5.5 8.5h13l-.9 10.2a2 2 0 0 1-2 1.8H8.4a2 2 0 0 1-2-1.8L5.5 8.5Z" />
    <Path d="M9 10.5V7a3 3 0 0 1 6 0v3.5" />
  </Icon>
);

export const HeartIcon = (p: IconProps) => (
  <Icon {...p}>
    <Path d="M12 19.5s-7.5-4.6-7.5-10A4.25 4.25 0 0 1 12 6.8a4.25 4.25 0 0 1 7.5 2.7c0 5.4-7.5 10-7.5 10Z" />
  </Icon>
);

export const UserIcon = (p: IconProps) => (
  <Icon {...p}>
    <Circle cx="12" cy="8.5" r="3.5" />
    <Path d="M5 19.5c1.3-3.3 3.9-5 7-5s5.7 1.7 7 5" />
  </Icon>
);

export const ChevronRightIcon = (p: IconProps) => (
  <Icon {...p}>
    <Path d="m9.5 6 6 6-6 6" />
  </Icon>
);

export const PlusIcon = (p: IconProps) => (
  <Icon {...p}>
    <Path d="M12 5v14M5 12h14" />
  </Icon>
);

export const MinusIcon = (p: IconProps) => (
  <Icon {...p}>
    <Path d="M5 12h14" />
  </Icon>
);

export const ArrowLeftIcon = (p: IconProps) => (
  <Icon {...p}>
    <Path d="M19.5 12h-15M10.5 6l-6 6 6 6" />
  </Icon>
);

export const GridIcon = (p: IconProps) => (
  <Icon {...p}>
    <Rect x="4" y="4" width="7" height="7" rx="2" />
    <Rect x="13" y="4" width="7" height="7" rx="2" />
    <Rect x="4" y="13" width="7" height="7" rx="2" />
    <Rect x="13" y="13" width="7" height="7" rx="2" />
  </Icon>
);

export const HomeIcon = (p: IconProps) => (
  <Icon {...p}>
    <Path d="M4.5 10.5 12 4.5l7.5 6V19a1 1 0 0 1-1 1h-4v-5.5h-5V20h-4a1 1 0 0 1-1-1v-8.5Z" />
  </Icon>
);

export const ScanIcon = (p: IconProps) => (
  <Icon {...p}>
    <Path d="M4 8V6a2 2 0 0 1 2-2h2M16 4h2a2 2 0 0 1 2 2v2M20 16v2a2 2 0 0 1-2 2h-2M8 20H6a2 2 0 0 1-2-2v-2" />
    <Path d="M7.5 12h9" />
  </Icon>
);

export const CheckIcon = (p: IconProps) => (
  <Icon {...p}>
    <Path d="m5 12.5 4.5 4.5L19 7.5" />
  </Icon>
);

export const PulseIcon = (p: IconProps) => (
  <Icon {...p}>
    <Path d="M3.5 12h4l2-5 4 10 2-5h5" />
  </Icon>
);

export const BellIcon = (p: IconProps) => (
  <Icon {...p}>
    <Path d="M6 16.5V11a6 6 0 0 1 12 0v5.5l1.5 1.5h-15L6 16.5Z" />
    <Path d="M10 20.5a2.2 2.2 0 0 0 4 0" />
  </Icon>
);

// Account menu (interim; Astra's names: package, return, invoice, refund, map-pin, settings,
// smartphone, help-circle, document, shield-lock, log-out).
export const PackageIcon = (p: IconProps) => (
  <Icon {...p}>
    <Path d="M3.5 7.5 12 3l8.5 4.5v9L12 21l-8.5-4.5v-9Z" />
    <Path d="M3.5 7.5 12 12l8.5-4.5M12 12v9M7.8 5.2l8.4 4.6" />
  </Icon>
);
export const ReturnIcon = (p: IconProps) => (
  <Icon {...p}>
    <Path d="M9 7 5 11l4 4" />
    <Path d="M5 11h9.5a4.5 4.5 0 0 1 0 9H12" />
  </Icon>
);
export const InvoiceIcon = (p: IconProps) => (
  <Icon {...p}>
    <Path d="M6 3h9l3 3v15l-2-1.2-2 1.2-2-1.2-2 1.2-2-1.2L6 21V3Z" />
    <Path d="M9 9h6M9 12.5h6M9 16h3.5" />
  </Icon>
);
export const RefundIcon = (p: IconProps) => (
  <Icon {...p}>
    <Circle cx="12" cy="12" r="8.5" />
    <Path d="M14.5 9.5c-.4-.9-1.4-1.5-2.5-1.5-1.4 0-2.5.8-2.5 2s1.1 1.7 2.5 2 2.5.8 2.5 2-1.1 2-2.5 2c-1.1 0-2.1-.6-2.5-1.5M12 6.5V8M12 16v1.5" />
  </Icon>
);
export const MapPinIcon = (p: IconProps) => (
  <Icon {...p}>
    <Path d="M12 21s-6.5-5.4-6.5-11a6.5 6.5 0 0 1 13 0c0 5.6-6.5 11-6.5 11Z" />
    <Circle cx="12" cy="10" r="2.4" />
  </Icon>
);
export const SettingsIcon = (p: IconProps) => (
  <Icon {...p}>
    <Circle cx="12" cy="12" r="3" />
    <Path d="M12 2.8v2.4M12 18.8v2.4M2.8 12h2.4M18.8 12h2.4M5.5 5.5l1.7 1.7M16.8 16.8l1.7 1.7M5.5 18.5l1.7-1.7M16.8 7.2l1.7-1.7" />
  </Icon>
);
export const SmartphoneIcon = (p: IconProps) => (
  <Icon {...p}>
    <Rect x="6.5" y="2.5" width="11" height="19" rx="2.5" />
    <Path d="M11 18.5h2" />
  </Icon>
);
export const HelpIcon = (p: IconProps) => (
  <Icon {...p}>
    <Circle cx="12" cy="12" r="8.5" />
    <Path d="M9.6 9.4a2.5 2.5 0 0 1 4.8.9c0 1.7-2.4 2.2-2.4 3.7M12 16.8v.2" />
  </Icon>
);
export const DocumentIcon = (p: IconProps) => (
  <Icon {...p}>
    <Path d="M6 3h8l4 4v14H6V3Z" />
    <Path d="M14 3v4h4M9 12h6M9 15.5h6" />
  </Icon>
);
export const ShieldLockIcon = (p: IconProps) => (
  <Icon {...p}>
    <Path d="M12 3 5 5.8v5.4c0 4.4 3 8.2 7 9.8 4-1.6 7-5.4 7-9.8V5.8L12 3Z" />
    <Rect x="9.3" y="11" width="5.4" height="4.2" rx="1" />
    <Path d="M10.4 11V9.8a1.6 1.6 0 0 1 3.2 0V11" />
  </Icon>
);
export const LogOutIcon = (p: IconProps) => (
  <Icon {...p}>
    <Path d="M14 4h4a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2h-4M10 16l-4-4 4-4M6 12h10" />
  </Icon>
);

// Delivery and collection (interim; Astra's names: truck, store).
export const TruckIcon = (p: IconProps) => (
  <Icon {...p}>
    <Path d="M2.5 6.5h11v9h-11ZM13.5 9.5h4l3 3.2v2.8h-7" />
    <Circle cx="6.5" cy="17.5" r="1.8" />
    <Circle cx="17" cy="17.5" r="1.8" />
  </Icon>
);
export const StoreIcon = (p: IconProps) => (
  <Icon {...p}>
    <Path d="M3.5 9.5 5 4.5h14l1.5 5M9.5 4.5 9 9.5M14.5 4.5l.5 5" />
    <Path d="M3.5 9.5a2.13 2.13 0 0 0 4.25 0 2.13 2.13 0 0 0 4.25 0 2.13 2.13 0 0 0 4.25 0 2.13 2.13 0 0 0 4.25 0" />
    <Path d="M5 11.5V20h14v-8.5M10 20v-4.5h4V20" />
  </Icon>
);

// Tracking (interim; Astra's names: refresh, arrow-up-right). Refresh is the logo's two curved arrows.
export const RefreshIcon = (p: IconProps) => (
  <Icon {...p}>
    <Path d="M4.5 11.2A7.6 7.6 0 0 1 18 7.2" />
    <Path d="M18.6 3.4v4.2h-4.2" />
    <Path d="M19.5 12.8A7.6 7.6 0 0 1 6 16.8" />
    <Path d="M5.4 20.6v-4.2h4.2" />
  </Icon>
);
export const ArrowUpRightIcon = (p: IconProps) => (
  <Icon {...p}>
    <Path d="M7 17 17 7M8.5 7H17v8.5" />
  </Icon>
);
