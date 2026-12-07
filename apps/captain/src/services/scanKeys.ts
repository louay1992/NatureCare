// The volume keys as the barcode scanner's trigger (Android, builds that carry the module): the native CaptainScanKeys module
// sits in front of the activity's key events only while armed. Builds without it simply have no volume trigger, and the
// preference that turns it off is hidden there.
import { useEffect, useRef } from "react";
import { AppState, Platform } from "react-native";
import { requireOptionalNativeModule, type NativeModule } from "expo";

type ScanKeyEvents = { onScanKey: (event: { action: "down" | "up" }) => void };
declare class ScanKeysModule extends NativeModule<ScanKeyEvents> {
  arm(): Promise<boolean>;
  disarm(): Promise<boolean>;
}
const scanKeys = Platform.OS === "android" ? requireOptionalNativeModule<ScanKeysModule>("CaptainScanKeys") : null;

/** This build can use a volume key as the scan trigger. */
export const scanKeysAvailable = !!scanKeys;

/** While `enabled` and the app is in front, a volume-key press calls `onDown`, its release `onUp`. Turning off, leaving
 *  the app or unmounting disarms it, and a key still held then counts as released. */
export function useScanKeys(enabled: boolean, onDown: () => void, onUp: () => void) {
  const handlers = useRef({ onDown, onUp });
  useEffect(() => { handlers.current = { onDown, onUp }; });
  useEffect(() => {
    if (!scanKeys || !enabled) return;
    let held = false, armed = false;
    const lift = () => { if (held) { held = false; handlers.current.onUp(); } };
    const arm = () => { if (!armed) { armed = true; void scanKeys.arm().catch(() => { armed = false; }); } };
    const disarm = () => { lift(); if (armed) { armed = false; void scanKeys.disarm().catch(() => {}); } };
    const keys = scanKeys.addListener("onScanKey", ({ action }) => {
      if (action === "down" && !held) { held = true; handlers.current.onDown(); }
      else if (action === "up") lift();
    });
    const app = AppState.addEventListener("change", (state) => (state === "active" ? arm() : disarm()));
    if (AppState.currentState === "active") arm();
    return () => { keys.remove(); app.remove(); disarm(); };
  }, [enabled]);
}
