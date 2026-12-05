// One Facebook and Instagram connection at a time, owned outside the screens: when the wallet lock closes «إعلاناتي» while
// she is in the Facebook app, or Android restarts the app, the attempt and her return point survive in storage (never the
// token) and the screen picks the result up where she started. A repeated or late answer from Facebook is harmless: the
// server claims an attempt once and returns the stored result to any later delivery.
import AsyncStorage from "@react-native-async-storage/async-storage";
import { readRecord, serverAnswer, type ConnectOrigin, type ConnectPlatform, type ConnectRecord } from "./connectFlow";
import { cancelMetaAttempt, finishAppConnect, metaStatus, metaUnavailable, startAppConnect, type MetaStatus } from "./meta";
import { openFacebookConsent } from "./metaApp";

export type ConnectView =
  | { phase: "starting" }
  | { phase: "consent"; record: ConnectRecord }
  | { phase: "verifying"; record: ConnectRecord }
  | { phase: "ready"; record: ConnectRecord; result: MetaStatus }
  | { phase: "cancelled"; record?: ConnectRecord }
  | { phase: "unavailable"; reason: string; record?: ConnectRecord }
  | { phase: "failed"; error: string; record?: ConnectRecord }
  | { phase: "expired"; record?: ConnectRecord };

const storageKey = (owner: string) => "naturecare.ads.meta-connect." + owner;
const lost = "ما وصلتنا نتيجة الموافقة من تطبيق فيسبوك. أعيدي المحاولة.";
let current: { owner: string; view: ConnectView; running: boolean } | null = null;
let generation = 0;
const dropped = new Set<string>();
const listeners = new Set<{ owner: string; listener: (view: ConnectView) => void }>();

function publish(owner: string, view: ConnectView, running: boolean) {
  current = { owner, view, running };
  for (const entry of listeners) if (entry.owner === owner) entry.listener(view);
}
async function save(record: ConnectRecord) {
  await AsyncStorage.setItem(storageKey(record.owner), JSON.stringify(record)).catch(() => undefined);
}

export function subscribeConnect(owner: string, listener: (view: ConnectView) => void) {
  const entry = { owner, listener };
  listeners.add(entry);
  return () => { listeners.delete(entry); };
}

export function connectRunning(owner: string) {
  return current?.owner === owner && current.running;
}

async function settle(record: ConnectRecord, status: MetaStatus) {
  // Another delivery of the same answer may still be verifying it: wait for the stored result instead of checking twice.
  for (let tries = 0; status.status === "pending" && tries < 8; tries++) {
    await new Promise((resolve) => setTimeout(resolve, 1200));
    if (dropped.has(record.attemptId)) return;
    status = await metaStatus(record.attemptId).catch(() => status);
  }
  if (dropped.has(record.attemptId)) return;
  const next: ConnectRecord = { ...record, phase: status.status === "ready" ? "ready" : status.status === "cancelled" ? "cancelled"
    : status.status === "expired" ? "expired" : "failed" };
  await save(next);
  publish(record.owner, next.phase === "ready" ? { phase: "ready", record: next, result: status }
    : next.phase === "cancelled" ? { phase: "cancelled", record: next }
      : next.phase === "expired" ? { phase: "expired", record: next }
        : { phase: "failed", record: next, error: status.status === "pending" ? lost : status.error || metaUnavailable }, false);
}

/** Starts on her tap: opens the attempt on the server, then Meta's consent inside the Facebook app. */
export async function beginConnect({ owner, platform, origin, draftId, focusKey }: {
  owner: string; platform: ConnectPlatform; origin: ConnectOrigin; draftId: string | null; focusKey?: string;
}) {
  if (connectRunning(owner)) return;
  const turn = ++generation;
  publish(owner, { phase: "starting" }, true);
  let record: ConnectRecord | undefined;
  try {
    const start = await startAppConnect(draftId);
    // She stopped before Facebook opened: close the attempt and open nothing.
    if (turn !== generation) { void cancelMetaAttempt(start.attemptId); return; }
    record = { owner, attemptId: start.attemptId, platform, origin, startedAt: Date.now(), phase: "consent", ...(focusKey ? { focusKey } : {}) };
    await save(record);
    publish(owner, { phase: "consent", record }, true);
    const answer = serverAnswer(await openFacebookConsent(start));
    if (dropped.has(record.attemptId)) return;
    if ("unavailable" in answer || "failed" in answer) {
      void cancelMetaAttempt(record.attemptId);
      const ended: ConnectRecord = { ...record, phase: "unavailable" in answer ? "unavailable" : "failed" };
      await save(ended);
      publish(owner, "unavailable" in answer ? { phase: "unavailable", reason: answer.unavailable, record: ended }
        : { phase: "failed", error: metaUnavailable, record: ended }, false);
      return;
    }
    if (answer.send.result === "token") publish(owner, { phase: "verifying", record }, true);
    await settle(record, await finishAppConnect(record.attemptId, answer.send));
  } catch (problem) {
    if (turn !== generation || record && dropped.has(record.attemptId)) return;
    const error = problem instanceof Error && problem.message ? problem.message : metaUnavailable;
    if (record) await save({ ...record, phase: "failed" });
    publish(owner, { phase: "failed", error, record: record && { ...record, phase: "failed" } }, false);
  }
}

/** She stopped waiting from the sheet: the server cancels the attempt, so a late answer from Facebook changes nothing. */
export async function cancelConnect(owner: string) {
  generation++;
  const view = current?.owner === owner ? current.view : undefined;
  const record = view && "record" in view ? view.record : undefined;
  if (record) {
    dropped.add(record.attemptId);
    void cancelMetaAttempt(record.attemptId);
    await save({ ...record, phase: "cancelled" });
  }
  publish(owner, { phase: "cancelled", record: record && { ...record, phase: "cancelled" } }, false);
}

/** What the screen should show when it opens: the running connection, or one left in storage by a closed screen. */
export async function resumeConnect(owner: string): Promise<ConnectView | null> {
  if (current?.owner === owner) return current.view;
  const record = readRecord(await AsyncStorage.getItem(storageKey(owner)).catch(() => null), owner, Date.now());
  if (!record) return null;
  if (record.phase === "consent" || record.phase === "ready") {
    // The app was restarted: ask the server what happened to the attempt.
    const status = await metaStatus(record.attemptId).catch(() => null);
    if (!status) { publish(owner, { phase: "failed", error: metaUnavailable, record }, false); return current!.view; }
    if (status.status === "pending") {
      void cancelMetaAttempt(record.attemptId);
      publish(owner, { phase: "failed", error: lost, record }, false);
      return current!.view;
    }
    await settle(record, status);
    return current?.owner === owner ? current.view : null;
  }
  const view: ConnectView = record.phase === "cancelled" ? { phase: "cancelled", record } : record.phase === "expired" ? { phase: "expired", record }
    : record.phase === "unavailable" ? { phase: "unavailable", reason: "facebook_app_missing", record } : { phase: "failed", error: metaUnavailable, record };
  publish(owner, view, false);
  return view;
}

/** She left the result (saved, closed or chose the link review): nothing is resumed again. */
export async function clearConnect(owner: string) {
  if (current?.owner === owner && !current.running) current = null;
  await AsyncStorage.removeItem(storageKey(owner)).catch(() => undefined);
}
