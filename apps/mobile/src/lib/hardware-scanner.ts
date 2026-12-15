/**
 * The barcode scanner built into a warehouse handheld (Urovo DT50). On a normal phone there isn't
 * one: `hasHardwareScanner` is false and the camera does the work. Native side: modules/hardware-scanner.
 */
import { requireOptionalNativeModule, type NativeModule } from "expo";
import { useEffect, useEffectEvent } from "react";

type ScannerModule = InstanceType<typeof NativeModule<{ onScan: (event: { code: string }) => void }>> & {
  isAvailable(): boolean;
  trigger(): boolean;
};

const scanner = requireOptionalNativeModule<ScannerModule>("HardwareScanner");

export const hasHardwareScanner: boolean = scanner?.isAvailable() ?? false;

/** Fires the beam from a button on screen, the same as squeezing the trigger. */
export function triggerScan(): void {
  if (hasHardwareScanner) scanner?.trigger();
}

/** Every trigger scan while this screen is open and `enabled`. Other screens never hear it. */
export function useHardwareScans(enabled: boolean, onScan: (code: string) => void): void {
  const handle = useEffectEvent(onScan);
  useEffect(() => {
    if (!enabled || !scanner || !hasHardwareScanner) return;
    const subscription = scanner.addListener("onScan", ({ code }) => handle(code));
    return () => subscription.remove();
  }, [enabled]);
}
