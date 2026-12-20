// send-push's delivery of the silent `access_revoked` signal (20261220093000_marketer_access_revoked_push.sql): to each
// capable marketer installation of the account, data-only (fcm.ts accessSignalMessage). Separate from index.ts so the
// tests drive it with stubs; index.ts passes the database read, the FCM sender and the removal of an unregistered token.
import type { NativeTarget } from "./fcm.ts";

type Sent = { ok: boolean; unregistered?: boolean };
export type AccessSignalDeps = {
  targets: (user: string) => Promise<{ data: NativeTarget[] | null; error: unknown }>;
  send: (device: NativeTarget) => Promise<Sent>;
  remove: (device: NativeTarget) => Promise<unknown>;
};

export async function deliverAccessSignal(user: string, deps: AccessSignalDeps) {
  let fcm_sent = 0, fcm_removed = 0, fcm_failed = 0;
  const { data, error } = await deps.targets(user);
  if (error) return { fcm_sent, fcm_removed, fcm_failed, native_error: "NATIVE_MIGRATION_REQUIRED" };
  for (const device of data ?? []) {
    // A marketer's signal only ever reaches the marketer package.
    if (device.app_scope !== "marketer") { fcm_failed++; continue; }
    try {
      const result = await deps.send(device);
      if (result.ok) fcm_sent++;
      else if (result.unregistered) { await deps.remove(device); fcm_removed++; }
      else fcm_failed++;
    } catch { fcm_failed++; }
  }
  return { fcm_sent, fcm_removed, fcm_failed, native_error: null };
}
