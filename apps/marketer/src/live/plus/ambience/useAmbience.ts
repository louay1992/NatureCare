// The scene on her membership card, as the server decides it (marketer_ambience), kept on the phone per account.
// - Asked again when Plus opens, when she returns to it, when the app comes back to the foreground, when a sync moves the
//   club lane (`revision`: an event, the safety cycle, a Plus notification), and at the scene's end or the schedule's
//   next boundary. No 30 s poll any more (owner, 19 December 2026: Plus has no timer of its own); a change from the
//   console reaches an open card with the next of those.
// - Offline, the last answer stays until its own end (model.ts); a failed request never removes a valid scene.
// - What she has already seen (one entrance per cycle) is remembered per account.
// - An answer that changes nothing the card shows (the same scene, window and texts; the server's clock within the
//   network's jitter) is kept quietly: no re-render, and the phone's copy is written again at most once an hour.
import { useCallback, useEffect, useReducer } from "react";
import { AppState } from "react-native";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { requestRpc } from "../../api";
import { liveAmbience, nextWake, readDecision, readSeen, type Ambience, type Decision, type Seen } from "./model";
import { mergeDecision } from "./plan";

const decisionKey = (account: string) => `nc-ambience:${account}`;
const seenKey = (account: string) => `nc-ambience-seen:${account}`;
type Slot = {
  decision: Decision | null | undefined; seen: Seen | null | undefined; flight?: Promise<void>; hydrating?: Promise<void>;
  /** The answer last written to the phone, and when. */
  stored?: { raw: string; at: number };
};
/** An unchanged answer refreshes the phone's copy (its time keeps an open-ended scene alive offline) this often. */
const REWRITE_MS = 3600_000;
/** The answer without the server's clock, which differs on every answer. */
const withoutNow = (value: unknown) => JSON.stringify(value, (key, v) => (key === "now" ? undefined : v));
const slots = new Map<string, Slot>();
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((listener) => listener());
const slotOf = (account: string) => {
  let slot = slots.get(account);
  if (!slot) slots.set(account, (slot = { decision: undefined, seen: undefined }));
  return slot;
};

function hydrate(account: string) {
  const slot = slotOf(account);
  slot.hydrating ??= (async () => {
    try {
      const [raw, seen] = await Promise.all([AsyncStorage.getItem(decisionKey(account)), AsyncStorage.getItem(seenKey(account))]);
      const cached = raw ? JSON.parse(raw) as { value: unknown; at: number } : null;
      if (slot.decision === undefined) slot.decision = cached ? readDecision(cached.value, Number(cached.at)) : null;
      if (cached && !slot.stored) slot.stored = { raw: withoutNow(cached.value), at: Number(cached.at) };
      if (slot.seen === undefined) slot.seen = seen ? readSeen(JSON.parse(seen)) : null;
    } catch {
      slot.decision ??= null;
      slot.seen ??= null;
    }
    emit();
  })();
  return slot.hydrating;
}

/** One request at a time per account. */
export function refreshAmbience(account: string) {
  const slot = slotOf(account);
  slot.flight ??= (async () => {
    await hydrate(account);
    const { data, error } = await requestRpc("marketer_ambience");
    if (error) return; // offline or refused: the last answer stays until its own end
    const at = Date.now();
    const read = readDecision(data, at);
    if (!read) return;
    const { decision, changed } = mergeDecision(slot.decision, read);
    slot.decision = decision;
    if (changed) emit();
    const raw = withoutNow(data);
    if (slot.stored && slot.stored.raw === raw && at - slot.stored.at < REWRITE_MS) return;
    slot.stored = { raw, at };
    await AsyncStorage.setItem(decisionKey(account), JSON.stringify({ value: data, at }));
  })().catch(() => undefined).finally(() => { slot.flight = undefined; });
  return slot.flight;
}

/** `watching`: Plus is on screen (not under the notifications panel). `revision`: the club lane, read again when it moves. */
export function useAmbience(account: string, watching: boolean, revision?: unknown): {
  ambience: Ambience | null; seen: Seen | null; ready: boolean; markSeen: (ambience: Ambience) => void;
} {
  const [, rerender] = useReducer((n: number) => n + 1, 0);
  const slot = slotOf(account);
  useEffect(() => {
    listeners.add(rerender);
    void hydrate(account);
    return () => { listeners.delete(rerender); };
  }, [account]);
  // Plus opened, she is back on it, a sync moved the club lane, or the app came back to the foreground: ask now.
  useEffect(() => {
    if (!watching) return;
    void refreshAmbience(account);
    const sub = AppState.addEventListener("change", (status) => { if (status === "active") void refreshAmbience(account); });
    return () => { sub.remove(); };
  }, [account, watching, revision]);
  // The scene's end and the schedule's next boundary, on the phone's clock (corrected by the server's).
  const decision = slot.decision;
  useEffect(() => {
    const wait = nextWake(decision);
    if (wait == null) return;
    const timer = setTimeout(() => { rerender(); void refreshAmbience(account); }, wait);
    return () => clearTimeout(timer);
  }, [account, decision]);
  const markSeen = useCallback((ambience: Ambience) => {
    const s = slotOf(account);
    if (s.seen?.cycle === ambience.cycle) return;
    s.seen = { cycle: ambience.cycle, scene: ambience.scene, at: Date.now() };
    void AsyncStorage.setItem(seenKey(account), JSON.stringify(s.seen)).catch(() => undefined);
  }, [account]);
  return { ambience: liveAmbience(decision), seen: slot.seen ?? null, ready: decision !== undefined && slot.seen !== undefined, markSeen };
}
