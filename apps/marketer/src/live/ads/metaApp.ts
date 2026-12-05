// Meta's consent inside the official Facebook app (modules/marketer-meta-login): never a browser or a web view.
import { requireOptionalNativeModule } from "expo";
import { Platform } from "react-native";
import type { NativeAnswer } from "./connectFlow";

type NativeMetaLogin = {
  facebookAppInstalled(): boolean;
  login(appId: string, clientToken: string, permissions: string[]): Promise<NativeAnswer>;
};

// The browser review journey (tests/e2e/review-ads-meta-connect.cjs) stands in for the Facebook app on the web preview;
// a web page has no other way in, and what it returns still goes through the server's check with Meta.
const review = Platform.OS === "web" ? (globalThis as { __naturecareMetaLoginReview?: NativeMetaLogin }).__naturecareMetaLoginReview : undefined;
const native = Platform.OS === "android" ? requireOptionalNativeModule<NativeMetaLogin>("MarketerMetaLogin") : review ?? null;

/** This build carries the Facebook app login (Android release and preview builds). */
export const metaAppBuilt = !!native;

export function facebookAppInstalled(): boolean {
  try { return !!native?.facebookAppInstalled(); } catch { return false; }
}

export async function openFacebookConsent(start: { appId: string; clientToken: string; permissions: string[] }): Promise<NativeAnswer> {
  if (!native) return { status: "unavailable", reason: "facebook_app_missing" };
  try {
    return await native.login(start.appId, start.clientToken, start.permissions);
  } catch {
    return { status: "error" };
  }
}
