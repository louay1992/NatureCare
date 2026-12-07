// What the approval waiting screen says after «تحديث الحالة» (AuthScreen.tsx WaitingScreen), and whether a failed
// refresh keeps the screen she sees (App.tsx reload). Kept free of native imports for tests.
import { programmeTime } from "./storefront/pointsHistory.ts";

const clock = (at: number) => programmeTime(new Date(at).toISOString());

/** Whether the last «تحديث الحالة» failed: a failure newer than the last answer. */
export function refreshFailed(checkedAt?: number, failedAt?: number) {
  return failedAt !== undefined && failedAt > (checkedAt ?? 0);
}

/** What the last «تحديث الحالة» found, read out once it answers (a live region). `lastGoodAt` is the last time her
 *  account was read successfully (the sign-in itself counts), shown when a refresh cannot reach the server. */
export function refreshResult(membership: string | null, refreshing: boolean, checkedAt?: number, failedAt?: number, lastGoodAt?: number) {
  if (refreshing) return "جارٍ التحقق من حالة طلبك…";
  if (refreshFailed(checkedAt, failedAt)) {
    const good = lastGoodAt ?? checkedAt;
    return good ? `تعذّر التحقق الآن · آخر تحقق ناجح ${clock(good)}` : "تعذّر التحقق الآن. تحققي من الإنترنت وأعيدي المحاولة.";
  }
  if (!checkedAt) return "";
  if (membership === "pending") return `لا يزال طلبك قيد المراجعة · آخر تحقق ${clock(checkedAt)}`;
  return `آخر تحقق ${clock(checkedAt)}`;
}

/** A refresh that fails keeps the account she already sees unless the server answered for good (the account is no
 *  longer a sales account): a lost connection or a busy server must not drop her to a bare error page. */
export function keepsSnapshot(problem: unknown) {
  return !(problem as { definitive?: unknown } | null)?.definitive;
}
