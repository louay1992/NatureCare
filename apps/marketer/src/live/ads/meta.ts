import Constants from "expo-constants";
import * as WebBrowser from "expo-web-browser";
import { Platform } from "react-native";
import { client } from "../api";

export type MetaAsset = { key: string; platform: "facebook" | "instagram"; name: string; pictureUrl?: string };
export type MetaDiscovery = { attemptId: string; assets: MetaAsset[] };
type MetaLink = { pageId: string; status: "verified" | "pending" | "awaiting_meta" | "verification" };
type MetaStatus = { status: "pending" | "ready" | "cancelled" | "expired" | "failed"; assets?: MetaAsset[] };

const endpoint = "ads-meta-connect";
const scheme = Constants.expoConfig?.scheme;
const nativeReturn = (Array.isArray(scheme) ? scheme[0] : scheme || "naturecare-marketer") + "://ads-meta-callback";
const unavailable = "تعذّر الربط مع Meta. جرّبي مرة ثانية أو أضيفي الصفحة بالرابط.";

export class MetaConnectCancelled extends Error {}

function checkCancelled(signal?: AbortSignal) {
  if (signal?.aborted) throw new MetaConnectCancelled();
}

async function request<T>(body: Record<string, unknown>, signal?: AbortSignal): Promise<T> {
  checkCancelled(signal);
  const { data, error } = await client.functions.invoke<T>(endpoint, { body, signal, timeout: 15_000 });
  checkCancelled(signal);
  if (error || !data) throw new Error(unavailable);
  return data;
}

export async function metaConnectAvailable(): Promise<boolean> {
  try {
    return (await request<{ available: boolean }>({ action: "availability" })).available === true;
  } catch {
    return false;
  }
}

function trustedMetaUrl(value: string) {
  const url = new URL(value);
  if (url.origin !== "https://www.facebook.com" || url.username || url.password || !/^\/v\d+\.\d+\/dialog\/oauth$/.test(url.pathname)) {
    throw new Error(unavailable);
  }
  return url.href;
}

function delay(milliseconds: number, signal?: AbortSignal): Promise<void> {
  checkCancelled(signal);
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      signal?.removeEventListener("abort", cancel);
      resolve();
    }, milliseconds);
    function cancel() {
      clearTimeout(timer);
      reject(new MetaConnectCancelled());
    }
    signal?.addEventListener("abort", cancel, { once: true });
  });
}

async function waitForAssets(attemptId: string, timeout: number, signal?: AbortSignal, popup?: Window): Promise<MetaDiscovery> {
  const deadline = Date.now() + timeout;
  let closedWhileFocused = false;
  while (Date.now() < deadline) {
    const result = await request<MetaStatus>({ action: "status", attemptId }, signal);
    if (result.status === "ready" && Array.isArray(result.assets)) return { attemptId, assets: result.assets };
    if (result.status === "cancelled") throw new MetaConnectCancelled();
    if (result.status !== "pending") throw new Error(unavailable);
    // Let the callback finish before treating a closed popup and regained app focus as cancellation.
    const closed = popup?.closed === true && document.hasFocus();
    if (closed && closedWhileFocused) throw new MetaConnectCancelled();
    closedWhileFocused = closed;
    await delay(Platform.OS === "web" ? 2500 : 1000, signal);
  }
  throw new Error("لم تكتمل الموافقة من Meta بعد. أعيدي الربط حين تكونين جاهزة.");
}

export async function discoverMetaAssets(signal?: AbortSignal): Promise<MetaDiscovery> {
  checkCancelled(signal);
  const web = Platform.OS === "web";
  // Open the web window during the tap. Meta never needs a reference to this account's app window.
  const popup = web && typeof window !== "undefined" ? window.open("about:blank", "_blank", "popup,width=560,height=680") : null;
  if (web && !popup) throw new Error("اسمحي بفتح نافذة Meta من المتصفح ثم أعيدي المحاولة.");
  let attemptId: string | undefined;
  let completed = false;
  try {
    if (popup) popup.opener = null;
    const start = await request<{ attemptId: string; authorizationUrl: string }>({ action: "start", surface: web ? "web" : "native" }, signal);
    if (typeof start.attemptId !== "string") throw new Error(unavailable);
    attemptId = start.attemptId;
    const authorizationUrl = trustedMetaUrl(start.authorizationUrl);
    if (popup) {
      popup.location.replace(authorizationUrl);
    } else {
      const dismiss = () => { try { WebBrowser.dismissAuthSession(); } catch { /* Android can dismiss via the OS. */ } };
      signal?.addEventListener("abort", dismiss, { once: true });
      const result = await WebBrowser.openAuthSessionAsync(authorizationUrl, nativeReturn)
        .finally(() => signal?.removeEventListener("abort", dismiss));
      checkCancelled(signal);
      if (result.type !== "success") throw new MetaConnectCancelled();
      const callback = new URL(result.url);
      const expected = new URL(nativeReturn);
      if (callback.protocol !== expected.protocol || callback.host !== expected.host || callback.pathname !== expected.pathname
        || callback.searchParams.get("attemptId") !== attemptId) {
        throw new Error(unavailable);
      }
    }
    const discovery = await waitForAssets(attemptId, web ? 240_000 : 12_000, signal, popup ?? undefined);
    completed = true;
    return discovery;
  } finally {
    popup?.close();
    if (attemptId && !completed) void cancelMetaDiscovery(attemptId);
  }
}

export function linkMetaAsset(attemptId: string, key: string, signal?: AbortSignal): Promise<MetaLink> {
  return request({ action: "connect", attemptId, key }, signal);
}

export function recheckMetaPage(pageId: string, signal?: AbortSignal): Promise<MetaLink> {
  return request({ action: "recheck", pageId }, signal);
}

export async function cancelMetaDiscovery(attemptId: string): Promise<void> {
  await request({ action: "cancel", attemptId }).catch(() => undefined);
}
