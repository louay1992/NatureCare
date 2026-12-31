// The ring of a fast order, as the phone keeps it (modules/captain-installer/…/ring). The phone rings, asks and answers by itself; the open
// app draws what it says, and tells it when the app has its own card before the captain's eyes, so that the two never stand over each other.
import { useCallback, useEffect, useState, useSyncExternalStore } from "react";
import { AppState, Platform } from "react-native";
import { requireOptionalNativeModule } from "expo";
import type { RingAnswer, RingFix, RingNews, RingReady, RingState } from "../domain/ring";
import { diagnostics } from "../diagnostics";

export interface RingChoices { tone: "bloom" | "bell" | "beat"; loud: boolean; shake: boolean; tried: number }
interface CaptainRing {
  addListener(event: "onRing", heard: (event: { ring: RingNews }) => void): { remove(): void };
  watch(): Promise<RingNews>;
  inside(open: boolean, shows: boolean): Promise<void>;
  carry(order: string, begins: boolean): Promise<void>;
  ask(key: string, answer: RingAnswer | null): Promise<void>;
  answer(key: string, answer: RingAnswer): Promise<void>;
  check(key: string): Promise<void>;
  dismiss(key: string): Promise<void>;
  settle(order: string, state: "accepted" | "declined"): Promise<void>;
  choices(): Promise<RingChoices>;
  choose(change: Partial<Omit<RingChoices, "tried">>): Promise<RingChoices>;
  look(letters: number, still: boolean, plain: boolean): Promise<void>;
  hear(tone: string): Promise<void>;
  quiet(): Promise<void>;
  tryOut(delay: number): Promise<boolean>;
  stopTrial(): Promise<void>;
  ready(): Promise<RingReady>;
  fix(what: RingFix): Promise<boolean>;
}
/** An offer on this app's own clock: `end` is on performance.now(). */
export type RingOn = RingState & { end: number };
export type RingNow = RingOn | { soon: true } | null;

// Only an Android phone rings. The browser journeys of this app stand a phone in its place.
const phone: CaptainRing | null = Platform.OS === "android" ? requireOptionalNativeModule<CaptainRing>("CaptainRing")
  : (globalThis as { captainRing?: CaptainRing }).captainRing ?? null;
const fault = (error: unknown) => { diagnostics.capture(error, { category: "native_handled", operation: "ring" }); };
const tell = (said: Promise<unknown> | undefined) => { void said?.catch(fault); };

let now: RingNow = null;
const listeners = new Set<() => void>();
function heard(news: RingNews) {
  const before = now && "key" in now ? now.order : "", order = news && "key" in news ? news.order : "";
  now = news && "key" in news ? { ...news, end: performance.now() + news.left } : news;
  if (order !== before && pages.size) inside();
  changed();
}
const changed = () => { for (const change of [...listeners]) change(); };

let mounted = 0, watching: { remove(): void }[] | undefined;
/** The orders whose offer a page of the app shows with its own buttons, and how many pages show each. */
const pages = new Map<string, number>();
let shown = "";
const inside = () => tell(phone?.inside(mounted > 0 && AppState.currentState === "active", !!now && "key" in now && pages.has(now.order)));
// The time that is left was counted by a clock that sleeps with the phone, so it is asked again whenever he comes back.
const again = () => { if (phone) void phone.watch().then(heard, fault); };

export const ring = {
  supported: !!phone,
  now: () => now,
  /** The app draws the card of the ring from here on. Without this, or with another window over it, the phone draws its own. */
  mount() {
    if (!phone) return () => {};
    mounted++;
    watching ??= [
      phone.addListener("onRing", (event) => heard(event.ring)),
      AppState.addEventListener("change", (state) => { if (state === "active") again(); inside(); }),
      ...(Platform.OS === "android" ? [AppState.addEventListener("focus", inside), AppState.addEventListener("blur", inside)] : []),
    ];
    again(); inside();
    return () => {
      mounted--; inside();
      if (!mounted) { watching?.forEach((w) => w.remove()); watching = undefined; }
    };
  },
  /** A page of the app shows this offer itself, with its own buttons: a card over it would say the same thing twice. */
  shows(order: string) {
    const count = (by: number) => {
      const pagesOf = (pages.get(order) || 0) + by;
      if (pagesOf > 0) pages.set(order, pagesOf); else pages.delete(order);
      shown = [...pages.keys()].join();
      inside(); changed();
    };
    count(1);
    return () => count(-1);
  },
  ask: (key: string, answer: RingAnswer | null) => tell(phone?.ask(key, answer)),
  answer: (key: string, answer: RingAnswer) => tell(phone?.answer(key, answer)),
  check: (key: string) => tell(phone?.check(key)),
  dismiss: (key: string) => tell(phone?.dismiss(key)),
  /** The page of the order takes his answer to the server itself: the phone is silent with his touch, and learns how it ended. */
  carry(order: string) {
    const key = now && "key" in now && now.order === order ? now.key : null;
    tell(phone?.carry(order, true));
    // The page says how it ended, so the card does not say it again.
    return (state: "accepted" | "declined" | null) => {
      tell(state ? phone?.settle(order, state) : phone?.carry(order, false));
      if (state && key) tell(phone?.dismiss(key));
    };
  },
  look: (letters: number, still: boolean, plain: boolean) => tell(phone?.look(letters, still, plain)),
  hear: (tone: string) => tell(phone?.hear(tone)),
  quiet: () => tell(phone?.quiet()),
  stopTrial: () => tell(phone?.stopTrial()),
  tryOut: async (delay: number) => !!(await phone?.tryOut(delay)),
  choices: async () => phone?.choices() ?? null,
  choose: async (change: Partial<Omit<RingChoices, "tried">>) => phone?.choose(change) ?? null,
  ready: async () => phone?.ready() ?? null,
  fix: async (what: RingFix) => !!(await phone?.fix(what)),
};
const subscribe = (change: () => void) => { listeners.add(change); return () => { listeners.delete(change); }; };
export const useRing = () => useSyncExternalStore(subscribe, ring.now, () => null);
/** Whether a page of the app shows the offer of this order itself. */
export const useRingShown = (order?: string) => useSyncExternalStore(subscribe, () => !!order && shown.split(",").includes(order), () => false);

/** What the phone says of itself, read again whenever he comes back from its settings. */
export function useRingReady() {
  const [ready, setReady] = useState<RingReady | null>(null);
  const read = useCallback(() => ring.ready().then(setReady, fault), []);
  useEffect(() => {
    if (!phone) return;
    void read();
    const back = AppState.addEventListener("change", (state) => { if (state === "active") void read(); });
    return () => back.remove();
  }, [read]);
  return { ready, read };
}
