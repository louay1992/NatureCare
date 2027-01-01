import { sendTwice } from "./outside.ts";
export type FcmAccount = { project_id: string; client_email: string; private_key: string };
export type NativeTarget = { installation_id: string; fcm_token: string; binding_id: string; app_scope: string; live_tracking?: boolean; live_tracking_notes?: boolean };
/** `signal`: a silent data-only message with nothing but its kind, the binding and the app scope (accessSignalMessage).
 *  `data`: fields the app itself reads and decides what to show for (dataMessage); `collapse` names the one it replaces. */
export type PushPayload = { title: string; body: string; tag?: string; url?: string; order_id?: string; pickup_id?: string; tracking?: Record<string, unknown>; signal?: "access_revoked";
  data?: Record<string, string>; collapse?: string; ttl?: number };
const DEFAULT_FCM_PROJECT_ID = "naturecare-a7173";

export function parseFcmAccount(raw: string | undefined, expectedProjectId?: string): FcmAccount | null {
  try {
    const value = JSON.parse(raw || "");
    const configuredProjectId = typeof Deno !== "undefined" ? Deno.env.get("FCM_PROJECT_ID")?.trim() : undefined;
    const expected = expectedProjectId ?? (configuredProjectId || DEFAULT_FCM_PROJECT_ID);
    return expected.length > 0 && value.project_id === expected && typeof value.client_email === "string" &&
      typeof value.private_key === "string" && value.private_key.includes("BEGIN PRIVATE KEY") ? value : null;
  } catch (_) { return null; }
}
const enc = new TextEncoder();
const b64 = (bytes: Uint8Array) => btoa(String.fromCharCode(...bytes)).replace(/=/g, "").replace(/\+/g, "-").replace(/\//g, "_");
const encoded = (value: unknown) => b64(enc.encode(JSON.stringify(value)));
const FCM_ERROR_CODES = new Set(["UNSPECIFIED_ERROR", "INVALID_ARGUMENT", "UNREGISTERED",
  "SENDER_ID_MISMATCH", "QUOTA_EXCEEDED", "UNAVAILABLE", "INTERNAL", "THIRD_PARTY_AUTH_ERROR",
  "PERMISSION_DENIED", "UNAUTHENTICATED", "NOT_FOUND", "RESOURCE_EXHAUSTED"]);
// Error messages may contain registration tokens; report only known public error codes.
export function fcmErrorCode(result: any): string {
  const code = result?.error?.details?.find((d: any) => FCM_ERROR_CODES.has(d?.errorCode))?.errorCode;
  return code || (FCM_ERROR_CODES.has(result?.error?.status) ? result.error.status : "UNSPECIFIED_ERROR");
}
const DEFAULT_APP_ORIGIN = "https://naturecare-operations.netlify.app";
function baseOrigin(appOrigin?: string) {
  try { return new URL(appOrigin || DEFAULT_APP_ORIGIN).origin; } catch (_) { return DEFAULT_APP_ORIGIN; }
}
/** A notice to an administrator names a place of the console, else the notification centre. The installed app (1.x, no longer
 *  built) takes /admin and /admin.html alone, so a press there opens its own start page. */
function consoleUrl(target: string | undefined, base: string) {
  try {
    const url = new URL(target || "", base);
    if (url.origin === base && url.pathname === "/console" && url.searchParams.has("open")) return url.pathname + url.search;
  } catch (_) { /* the centre */ }
  return "/console?open=notifications";
}
export function notificationUrl(scope: string, payload: PushPayload, appOrigin?: string) {
  const base = baseOrigin(appOrigin);
  if (scope === "admin") return consoleUrl(payload.url, base);
  // The storefront parser is shared. Only its internal route uses this name.
  if (scope === "supervisor") scope = "marketer";
  const fallback = "/" + scope + ".html";
  let url: URL;
  try { url = new URL(payload.url || fallback, base); } catch (_) { url = new URL(fallback, base); }
  if (url.origin !== base || !["/" + scope, fallback].includes(url.pathname)) url = new URL(fallback, base);
  // Older database triggers identify order events with these tag prefixes.
  const legacy = /^(?:o|n|e|s|c)([0-9a-f]{8}-[0-9a-f-]{27,})$/i.exec(payload.tag || "")?.[1];
  const order = payload.order_id || legacy;
  if (order && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(order)) url.searchParams.set("order", order);
  if (scope === "marketer" && payload.pickup_id && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(payload.pickup_id)) {
    url.searchParams.delete("order");
    url.searchParams.set("pickup", payload.pickup_id);
  }
  url.searchParams.set("notification", "1");
  return url.pathname + url.search;
}

// Each app scope is its own Android package; a token can never be used for another app's messages.
export function packageFor(scope: string, preview = false) {
  return (scope === "marketer" || scope === "supervisor" ? "net.naturecare." + scope : "net.naturecare.delivery." + scope) + (preview ? ".preview" : "");
}

/** The silent `access_revoked` signal (20261220093000_marketer_access_revoked_push.sql): data-only, no notification
 *  block, no title, body or url. The marketer receiver (MarketerPushService) checks the binding and shows nothing. */
export function accessSignalMessage(device: NativeTarget, preview = false) {
  return { token: device.fcm_token, data: { kind: "access_revoked", binding_id: device.binding_id, app_scope: device.app_scope },
    android: { priority: "HIGH", ttl: "3600s", restricted_package_name: packageFor(device.app_scope, preview) } };
}

/** The offer of a fast order and its end (express-ring.ts), for the captain app's own receiver. */
export function dataMessage(device: NativeTarget, payload: PushPayload, preview = false) {
  return { token: device.fcm_token, data: { ...payload.data, binding_id: device.binding_id, app_scope: device.app_scope },
    android: { priority: "HIGH", ttl: (payload.ttl ?? 3600) + "s", ...(payload.collapse ? { collapse_key: payload.collapse } : {}),
      restricted_package_name: packageFor(device.app_scope, preview) } };
}

export function createFcmSender(account: FcmAccount, http: typeof fetch = fetch, appOrigin?: string, preview = false) {
  let cached: { token: string; until: number } | null = null;
  let refreshing: Promise<string> | null = null;
  async function authorize(): Promise<string> {
    if (cached && cached.until > Date.now() + 60000) return cached.token;
    if (refreshing) return refreshing;
    refreshing = (async () => {
      if (!account?.project_id || !account.client_email || !account.private_key) throw new Error("FCM_NOT_CONFIGURED");
      const pem = account.private_key.replace(/-----[^-]+-----/g, "").replace(/\s/g, "");
      const key = await crypto.subtle.importKey("pkcs8", Uint8Array.from(atob(pem), c => c.charCodeAt(0)),
        { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" }, false, ["sign"]);
      const now = Math.floor(Date.now() / 1000);
      const content = encoded({ alg: "RS256", typ: "JWT" }) + "." + encoded({
        iss: account.client_email, scope: "https://www.googleapis.com/auth/firebase.messaging",
        aud: "https://oauth2.googleapis.com/token", iat: now, exp: now + 3600
      });
      const signature = await crypto.subtle.sign("RSASSA-PKCS1-v1_5", key, enc.encode(content));
      const response = await sendTwice(() => http("https://oauth2.googleapis.com/token", { method: "POST",
        headers: { "content-type": "application/x-www-form-urlencoded" },
        body: new URLSearchParams({ grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer", assertion: content + "." + b64(new Uint8Array(signature)) }),
        signal: AbortSignal.timeout(10000) }));
      const result = await response.json();
      if (!response.ok || !result.access_token) throw new Error("FCM_AUTH_FAILED");
      cached = { token: result.access_token, until: Date.now() + Number(result.expires_in || 3600) * 1000 };
      return cached.token;
    })().finally(() => { refreshing = null; });
    return refreshing;
  }
  return async (device: NativeTarget, payload: PushPayload) => {
    const token = await authorize();
    const tracking = payload.tracking ? { ...payload.tracking } : undefined;
    // Free-form captain notes never leave the server for legacy or non-opted-in installations.
    if (tracking && device.live_tracking_notes !== true) delete tracking.status_note;
    const response = await sendTwice(() => http("https://fcm.googleapis.com/v1/projects/" + encodeURIComponent(account.project_id) + "/messages:send", {
      method: "POST", headers: { authorization: "Bearer " + token, "content-type": "application/json" },
      body: JSON.stringify({ message: payload.signal === "access_revoked" ? accessSignalMessage(device, preview) :
        payload.data ? dataMessage(device, payload, preview) : { token: device.fcm_token,
        // Data-only messages let Android reject a queued message after account changes.
        data: { title: payload.title, body: payload.body, tag: payload.tag || "", binding_id: device.binding_id,
          app_scope: device.app_scope, ...(device.live_tracking && payload.tracking ? { kind: "order_tracking", tracking: JSON.stringify(tracking) } : {}), url: notificationUrl(device.app_scope, payload, appOrigin) },
        android: device.app_scope === "marketer" && !device.live_tracking
          // Older marketer versions retain their system notification. Opted-in installations use the native receiver.
          ? { priority: "HIGH", ttl: "3600s", restricted_package_name: packageFor(device.app_scope, preview),
            notification: { title: payload.title, body: payload.body, channel_id: "order_updates", tag: payload.tag || undefined, visibility: "PRIVATE" } }
          : { priority: "HIGH", ttl: ["marketer", "supervisor"].includes(device.app_scope) ? "3600s" : (payload.ttl ?? 86400) + "s", restricted_package_name: packageFor(device.app_scope, preview) }
      } }), signal: AbortSignal.timeout(10000)
    }));
    const result = await response.json();
    const unregistered = (result.error?.details || []).some((d: { errorCode?: string }) => d.errorCode === "UNREGISTERED");
    return { ok: response.ok, message_id: result.name || null, unregistered, status: response.status,
      error_code: response.ok ? null : fcmErrorCode(result) };
  };
}
