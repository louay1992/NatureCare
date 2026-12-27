import { useEffect, useSyncExternalStore } from "react";
import { client } from "./api";
import { liveBus, onLiveActivity } from "./liveBus";
import { previewOperations } from "./previewOperations";
import type { Snapshot } from "../domain/types";
import type { StockRow } from "../domain/stock";

// Read-only counts last within this signed-in session. A reassignment, a
// different filter, or a switch to another captain must never reuse the rows.
type CountDraft = { rows: StockRow[]; counts: Record<number, number>; at: number; entry: string };
const drafts = new Map<string, CountDraft>();
export const countScope = (data: Snapshot, selection = "full") =>
  JSON.stringify([data.owner, data.captain.id, data.captain.warehouse_id, selection]);
export const savedCount = (scope: string) => drafts.get(scope);
export function rememberCount(scope: string, value: CountDraft) {
  drafts.delete(scope);
  if (drafts.size >= 12) drafts.delete(drafts.keys().next().value!);
  drafts.set(scope, value);
}

// All entry points and the active sheet share one reader and one private
// channel. A late reply cannot revive a disabled count or an old session.
const listeners = new Set<() => void>();
let enabled = false, generation = 0;
let stop: (() => void) | undefined;
export const mayCount = () => enabled;
function publish(value: boolean) {
  if (enabled === value) return;
  enabled = value;
  for (const listener of listeners) listener();
}

async function check(interactive: boolean) {
  const request = ++generation;
  try {
    const { data, error } = await previewOperations.run(async () => client.rpc("captain_quick_count_enabled"));
    if (error || typeof data !== "boolean") throw Error();
    if (request === generation) publish(data);
    return request === generation && data;
  } catch {
    // No new count may be recorded on an unknown grant. Keep an entered
    // quantity visible on a transient submit failure so it can be retried.
    if (!interactive && request === generation) publish(false);
    if (interactive) throw Error("تعذّر التحقق من إتاحة العدّ. تأكد من الاتصال وحاول مجدداً.");
    return false;
  }
}
export async function verifyCount() {
  if (mayCount() && !await check(true) && mayCount()) throw Error("تغيّر الاتصال. أعد المحاولة.");
  return mayCount();
}
function watch() {
  let timer: ReturnType<typeof setTimeout>;
  const refresh = () => {
    clearTimeout(timer);
    if (liveBus.state() === "paused") return;
    void check(false);
    // The full stock digest does not contain this switch. Only fall back to
    // frequent reads when the captain's private channel is not live.
    timer = setTimeout(refresh, liveBus.state() === "live" ? 15 * 60_000 : 20_000);
  };
  const disconnect = liveBus.on(kind => { if (kind === "quick_count") refresh(); });
  const unwatch = onLiveActivity(refresh);
  refresh();
  return () => {
    generation++;
    enabled = false;
    clearTimeout(timer);
    disconnect();
    unwatch();
  };
}
function subscribe(listener: () => void) {
  listeners.add(listener);
  stop ??= watch();
  return () => {
    listeners.delete(listener);
    if (!listeners.size) { stop?.(); stop = undefined; }
  };
}
client.auth.onAuthStateChange(event => {
  if (event === "SIGNED_OUT") {
    generation++;
    drafts.clear();
    publish(false);
  }
});
export function useAuditEnabled(close?: (open: boolean) => void) {
  const available = useSyncExternalStore(subscribe, mayCount, () => false);
  useEffect(() => {
    if (close) return subscribe(() => { if (!mayCount()) close(false); });
  }, [close]);
  return available;
}
