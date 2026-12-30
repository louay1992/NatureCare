import { Platform, StatusBar } from "react-native";
import { requireOptionalNativeModule } from "expo";

export interface NativePushState {
  id: string;
  secret: string;
  token: string;
  owner: string;
  binding: string;
  pendingUnbind: boolean;
  generation: number;
  lastReceivedAt: number;
}
interface CaptainNative {
  pushState(): Promise<NativePushState>;
  claimExchangeNotice?(tag: string, owner: string, binding: string): Promise<boolean>;
  flushPush(): Promise<boolean>;
  savePushBinding(id: string, secret: string, token: string, owner: string, binding: string, generation: number): Promise<boolean>;
  clearPushBinding(): Promise<boolean>;
  /** Optional on builds before 3.7: masks amounts in system notifications. */
  setNotificationPrivacy?(hideAmounts: boolean): Promise<boolean>;
  /** Optional on builds before the leaf design: whether the first window of a start stands in the dark. */
  keepStartTheme?(dark: boolean): Promise<boolean>;
  /** Whether the marks of the clock and of the phone's own keys are dark: in every window of the app. */
  drawBars?(top: boolean, foot: boolean): Promise<boolean>;
  legacyState(): Promise<{ session?: string | null; signedOut?: boolean; read: boolean }>;
  /** Optional on builds before 3.7: the enabled occasion launcher alias, and switching to another one. */
  currentIcon?(names: string[]): string;
  applyIcon?(name: string, names: string[]): boolean;
}
export const native = Platform.OS === "android"
  ? requireOptionalNativeModule<CaptainNative>("CaptainInstaller") : null;

/** Applies the captain's notification privacy preference to the native notification service (Android only). */
export function applyNotificationPrivacy(hideAmounts: boolean) {
  void native?.setNotificationPrivacy?.(hideAmounts).catch(() => {});
}

/** The clock over the head of a page and the phone's keys over its foot, dark or light as the page in front says (`usePhoneBars`). */
export function drawBars(top: "light" | "dark", foot: "light" | "dark") {
  if (native?.drawBars) void native.drawBars(top === "dark", foot === "dark").catch(() => {});
  else StatusBar.setBarStyle(top === "dark" ? "dark-content" : "light-content");
}

/** The window Android draws before the app is there follows the theme the captain chose (Android 12 and later). */
export function keepStartTheme(dark: boolean) {
  void native?.keepStartTheme?.(dark).catch(() => {});
}
