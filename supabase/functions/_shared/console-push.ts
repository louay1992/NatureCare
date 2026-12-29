// send-push's delivery of a console notice (20261231091000_console_push.sql). The database hands over the id of the notice and
// nothing of it; whom it may reach now, and the generic line each of them gets, are the answer of console_push_targets.
// Separate from index.ts so the tests drive it with stubs: tests/console-push-send.test.cjs.
import type { NativeTarget, PushPayload } from "./fcm.ts";

/** A line on the lock screen: «4 طلبات قرار بانتظارك». No name, phone, address, amount or order number is ever in it. */
export type ConsoleMessage = {
  title: string; body: string; tag: string; kind: string; count: number; target: Record<string, string>; url: string; icon: string;
};
type Browser = { id: string; endpoint: string; p256dh: string; auth: string };
/** The devices of the accounts that get the same line; ttl: the seconds it may wait for a phone that is off. */
export type ConsoleReach = { message: ConsoleMessage; ttl: number; web: Browser[]; native: NativeTarget[] };
type WebOptions = { TTL: number; urgency: "high"; topic: string };
export type ConsoleDeps = {
  targets: (notice: string) => Promise<{ data: ConsoleReach[] | null; error: unknown }>;
  web: (browser: Browser, message: string, options: WebOptions) => Promise<"sent" | "expired" | "unsupported" | "failed">;
  /** Null while the phones are not configured. */
  native: ((device: NativeTarget, payload: PushPayload) => Promise<{ ok: boolean; unregistered?: boolean }>) | null;
  /** How many went; null when the removal failed. */
  removeWeb: (browser: Browser) => Promise<number | null>;
  removeNative: (device: NativeTarget) => Promise<unknown>;
};

/** What the administrators get from a database without that migration: it still sends the whole notice, and none of it goes on. */
export const generalConsoleNotice = {
  title: "NatureCare", body: "إشعار جديد في اللوحة", tag: "console:notice", url: "/console?open=notifications", icon: "/icons/admin-192.png",
};

export async function deliverConsoleNotice(notice: string, deps: ConsoleDeps) {
  const done = { sent: 0, removed: 0, web_unsupported: 0, web_failed: 0, fcm_sent: 0, fcm_removed: 0, fcm_failed: 0,
    native_error: null as string | null, web_error: null as string | null };
  const { data, error } = await deps.targets(notice);
  if (error) return { ...done, web_error: "CONSOLE_TARGETING_UNAVAILABLE" };

  const toBrowser = async ({ message, ttl }: ConsoleReach, browser: Browser) => {
    // The topic keeps one line of each kind in the push service too, so a phone that was off gets the newest alone.
    const result = await deps.web(browser, JSON.stringify(message), { TTL: ttl, urgency: "high", topic: "console-" + message.kind });
    if (result === "sent") done.sent++;
    else if (result === "unsupported") done.web_unsupported++;
    else if (result === "failed") done.web_failed++;
    else {
      const removed = await deps.removeWeb(browser).catch(() => null);
      if (removed === null) done.web_failed++;
      else done.removed += removed;
    }
  };
  const toPhone = async ({ message, ttl }: ConsoleReach, device: NativeTarget) => {
    if (!deps.native) { done.native_error = "FCM_NOT_CONFIGURED"; return; }
    try {
      const { title, body, tag, url } = message;
      const result = await deps.native(device, { title, body, tag, url, ttl });
      if (result.ok) done.fcm_sent++;
      else if (result.unregistered) { await deps.removeNative(device); done.fcm_removed++; }
      else done.fcm_failed++;
    } catch { done.fcm_failed++; }
  };
  await Promise.all((data ?? []).flatMap((reach) => [
    ...reach.web.map((browser) => toBrowser(reach, browser)), ...reach.native.map((device) => toPhone(reach, device)),
  ]));
  return done;
}
