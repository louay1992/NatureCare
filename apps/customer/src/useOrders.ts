// Her orders as the screens read them: a tab of «طلباتي» page by page, and one order kept fresh while it is on its way.
// What was last read is kept (in memory for this visit, on the device for the next one, under her own user id), so Back
// and a reload show the list at once and a lost connection still shows the last state, marked as such. An older answer
// never replaces a newer one (the order's revision only goes up). Signing out forgets it all (storage.forgetCarts).
import { useCallback, useEffect, useRef, useState } from "react";
import { AppState, Platform } from "react-native";
import { AccountError, hasSession, myOrders, orderView, readMe, sessionUser, type StoreLine } from "./account";
import { canOrder } from "./config";
import { appendPage, changeSentence, isNewer, PAGE, signedOutError, type OrderCard, type OrderDetail } from "./orders";
import type { OrdersTab } from "./route";
import { load, save } from "./storage";

const KEY = "naturecare.customer.orders.";
const SLOW_MS = 6000;
/** How often an order on its way is read again while its screen is open (and on every return to the page). */
export const REFRESH_MS = 30000;

type Kept<T> = { value: T; at: string };
type Me = { name: string | null; store: StoreLine | null };
let me: Promise<Me> | null = null;
/** The user these caches belong to, from the last session read: a cache under another id is never shown. */
let who: string | null = null;
const lists = new Map<string, Kept<{ orders: OrderCard[]; next: string | null }>>();
const views = new Map<string, Kept<OrderDetail>>();
/** Whoever is signed in now: another person than these caches' means they go first. True: they went. */
function meet(user: string) {
  const other = !!who && who !== user;
  if (other) forgetOrders();
  who = user;
  return other;
}
/** Signing out, or another person signing in: what this visit held of her orders, name and store goes with her. */
export function forgetOrders() {
  who = null; me = null; lists.clear(); views.clear();
  for (const reread of named) reread();
}
/** The headers on screen that name her: read again when she goes. */
const named = new Set<() => void>();

async function remember<T>(key: string, value: T) {
  const kept: Kept<T> = { value, at: new Date().toISOString() };
  await save(key, JSON.stringify(kept));
  return kept;
}
async function recall<T>(key: string): Promise<Kept<T> | null> {
  const text = await load(key);
  try { return text ? (JSON.parse(text) as Kept<T>) : null; } catch { return null; }
}

/** Why a read failed, in her words. */
function failure(error: unknown, one = false): { kind: "signedOut" } | { kind: "offline" | "server"; message: string } {
  if (error instanceof AccountError && signedOutError(error.code)) return { kind: "signedOut" };
  if (error instanceof AccountError && error.code === "offline") return { kind: "offline", message: error.message };
  return { kind: "server", message: one ? "تعذّر قراءة هذا الطلب الآن. أعد المحاولة بعد قليل." : "تعذّر قراءة طلباتك الآن. أعد المحاولة بعد قليل." };
}

/** One order changed: the cards of it in every kept tab follow, so Back to the list shows its new state. */
function patchLists(order: OrderDetail) {
  for (const [key, kept] of lists) {
    if (!kept.value.orders.some((o) => o.id === order.id)) continue;
    const orders = kept.value.orders.map((o) => (o.id === order.id && isNewer(o, order) ? { ...o, ...pickCard(order) } : o));
    lists.set(key, { ...kept, value: { ...kept.value, orders } });
  }
}
const pickCard = (o: OrderDetail): OrderCard => ({ id: o.id, order_no: o.order_no, created_at: o.created_at, stage: o.stage, stage_label: o.stage_label, tab: o.tab,
  revision: o.revision, updated_at: o.updated_at, total: o.total, net: o.net, returns: o.returns, partly_returned: o.partly_returned,
  appointment: o.appointment, summary: o.summary });

/** Calls `fn` whenever the page or the app comes back to the front. */
function useOnReturn(fn: () => void) {
  const latest = useRef(fn);
  useEffect(() => { latest.current = fn; });
  useEffect(() => {
    if (Platform.OS === "web" && typeof document !== "undefined") {
      const onVisible = () => { if (document.visibilityState === "visible") latest.current(); };
      const onFocus = () => latest.current();
      document.addEventListener("visibilitychange", onVisible);
      window.addEventListener("focus", onFocus);
      return () => { document.removeEventListener("visibilitychange", onVisible); window.removeEventListener("focus", onFocus); };
    }
    const sub = AppState.addEventListener("change", (s) => { if (s === "active") latest.current(); });
    return () => sub.remove();
  }, []);
}

export type ListState =
  | { phase: "loading"; slow: boolean }
  | { phase: "signedOut" }
  | { phase: "failed"; kind: "offline" | "server"; message: string }
  | { phase: "ready"; orders: OrderCard[]; next: string | null; refreshing: boolean;
      /** Shown from what was kept, because the server could not be reached (when it was kept). */
      stale: string | null; more: "idle" | "loading" | "failed" };

/** One tab of «طلباتي». `session` changes when she signs in, to read again. */
export function useOrderList(tab: OrdersTab, session: number) {
  const memKey = `${who}|${tab}`;
  const [state, setState] = useState<ListState>(() => {
    const kept = who ? lists.get(memKey) : undefined;
    return kept ? { phase: "ready", ...kept.value, refreshing: true, stale: null, more: "idle" } : { phase: "loading", slow: false };
  });
  const [attempt, setAttempt] = useState(0);
  // A tab switch (or signing in) shows the new tab's kept cards at once, or its skeleton: never the last tab's cards.
  const [shownFor, setShownFor] = useState(`${tab}|${session}`);
  if (shownFor !== `${tab}|${session}`) {
    setShownFor(`${tab}|${session}`);
    const kept = who ? lists.get(memKey) : undefined;
    setState(kept ? { phase: "ready", ...kept.value, refreshing: true, stale: null, more: "idle" } : { phase: "loading", slow: false });
  }
  useEffect(() => {
    let alive = true;
    const slow = setTimeout(() => { if (alive) setState((s) => (s.phase === "loading" ? { phase: "loading", slow: true } : s)); }, SLOW_MS);
    void (async () => {
      const user = await sessionUser();
      if (!alive) return;
      if (!user) { setState({ phase: "signedOut" }); return; }
      if (meet(user)) setState({ phase: "loading", slow: false });
      const storeKey = `${KEY}${user}.list.${tab}`;
      let fallback = lists.get(`${user}|${tab}`) ?? null;
      if (!fallback) {
        fallback = await recall(storeKey);
        if (!alive) return;
        if (fallback) setState({ phase: "ready", ...fallback.value, refreshing: true, stale: null, more: "idle" });
      }
      try {
        // As many as she had loaded (a reload lands where she was), within the server's 50.
        const limit = Math.min(50, Math.max(PAGE, fallback?.value.orders.length ?? 0));
        const page = await myOrders(tab, null, limit);
        if (!alive) return;
        const value = { orders: page.orders, next: page.next };
        lists.set(`${user}|${tab}`, { value, at: new Date().toISOString() });
        void remember(storeKey, value);
        setState({ phase: "ready", ...value, refreshing: false, stale: null, more: "idle" });
      } catch (error) {
        if (!alive) return;
        const why = failure(error);
        if (why.kind === "signedOut") { setState({ phase: "signedOut" }); return; }
        setState(fallback ? { phase: "ready", ...fallback.value, refreshing: false, stale: fallback.at, more: "idle" } : { phase: "failed", ...why });
      } finally { clearTimeout(slow); }
    })();
    return () => { alive = false; clearTimeout(slow); };
  }, [tab, session, attempt]);

  const retry = useCallback(() => {
    setState((s) => (s.phase === "ready" ? { ...s, refreshing: true } : { phase: "loading", slow: false }));
    setAttempt((n) => n + 1);
  }, []);
  const loadMore = useCallback(async () => {
    if (state.phase !== "ready" || !state.next || state.more === "loading") return;
    const before = state.next;
    setState((s) => (s.phase === "ready" ? { ...s, more: "loading" } : s));
    try {
      const page = await myOrders(tab, before, PAGE);
      setState((s) => {
        if (s.phase !== "ready" || s.next !== before) return s;
        const value = { orders: appendPage(s.orders, page.orders), next: page.next };
        if (who) { lists.set(`${who}|${tab}`, { value, at: new Date().toISOString() }); void remember(`${KEY}${who}.list.${tab}`, value); }
        return { ...s, ...value, more: "idle" };
      });
    } catch {
      setState((s) => (s.phase === "ready" ? { ...s, more: "failed" } : s));
    }
  }, [state, tab]);
  useOnReturn(() => { if (state.phase === "ready" && !state.refreshing) retry(); });
  return { state, retry, loadMore };
}

export type OrderState =
  | { phase: "loading"; slow: boolean }
  | { phase: "signedOut" }
  | { phase: "notFound" }
  | { phase: "failed"; kind: "offline" | "server"; message: string }
  | { phase: "ready"; order: OrderDetail; stale: string | null; refreshing: boolean;
      /** The last change, in one sentence, for the screen's status line; `seq` tells two equal sentences apart. */
      news: { text: string; seq: number } | null };

/** One of her orders. While it is on its way it is read again every 30 s and whenever the page comes back. */
export function useOrder(id: string, session: number) {
  const [state, setState] = useState<OrderState>(() => {
    const kept = who ? views.get(`${who}|${id}`) : undefined;
    return kept ? { phase: "ready", order: kept.value, stale: null, refreshing: true, news: null } : { phase: "loading", slow: false };
  });
  const current = useRef<OrderDetail | null>(state.phase === "ready" ? state.order : null);
  const seq = useRef(0);
  const busy = useRef(false);

  const read = useCallback(async (first: boolean) => {
    if (busy.current) return;
    busy.current = true;
    const slow = first ? setTimeout(() => setState((s) => (s.phase === "loading" ? { phase: "loading", slow: true } : s)), SLOW_MS) : undefined;
    try {
      const user = await sessionUser();
      if (!user) { setState({ phase: "signedOut" }); return; }
      if (meet(user)) { current.current = null; first = true; setState({ phase: "loading", slow: false }); }
      const storeKey = `${KEY}${user}.order.${id}`;
      if (first && !current.current) {
        const kept = await recall<OrderDetail>(storeKey);
        if (kept && !current.current) { current.current = kept.value; setState({ phase: "ready", order: kept.value, stale: null, refreshing: true, news: null }); }
      }
      try {
        const answer = await orderView(id);
        if (answer.status !== "ok") {
          // Not hers, or not there: the same neutral answer, and nothing of it kept.
          views.delete(`${user}|${id}`); current.current = null;
          void save(storeKey, "");
          setState({ phase: "notFound" });
          return;
        }
        const next = answer.order, prev = current.current;
        if (prev && !isNewer(prev, next)) { setState((s) => (s.phase === "ready" ? { ...s, refreshing: false, stale: null } : s)); return; }
        const text = prev && !first ? changeSentence(prev, next) : null;
        current.current = next;
        views.set(`${user}|${id}`, { value: next, at: new Date().toISOString() });
        patchLists(next);
        void remember(storeKey, next);
        setState((s) => ({ phase: "ready", order: next, stale: null, refreshing: false,
          news: text ? { text, seq: ++seq.current } : s.phase === "ready" ? s.news : null }));
      } catch (error) {
        const why = failure(error, true);
        if (why.kind === "signedOut") { setState({ phase: "signedOut" }); return; }
        const kept = views.get(`${user}|${id}`) ?? (current.current ? { value: current.current, at: "" } : await recall<OrderDetail>(storeKey));
        setState(kept && kept.value ? { phase: "ready", order: kept.value, stale: kept.at || new Date().toISOString(), refreshing: false, news: null } : { phase: "failed", ...why });
      }
    } finally {
      if (slow) clearTimeout(slow);
      busy.current = false;
    }
  }, [id]);

  useEffect(() => { void read(true); }, [read, session]);
  const active = state.phase === "ready" && state.order.tab === "active";
  useEffect(() => {
    if (!active) return;
    const timer = setInterval(() => {
      if (Platform.OS === "web" && typeof document !== "undefined" && document.visibilityState !== "visible") return;
      void read(false);
    }, REFRESH_MS);
    return () => clearInterval(timer);
  }, [active, read]);
  useOnReturn(() => { if (state.phase === "ready" || state.phase === "failed") void read(false); });
  const retry = useCallback(() => {
    setState((s) => (s.phase === "ready" ? { ...s, refreshing: true } : { phase: "loading", slow: false }));
    void read(false);
  }, [read]);
  return { state, retry };
}

/** Her name and the store her account follows, for the list's header, «تسوّق من …» and the way back to it. Read once a
 *  visit, and again after she signs in. */
export function useMe(session: number) {
  const [value, setValue] = useState<Me>({ name: null, store: null });
  const [again, setAgain] = useState(0);
  useEffect(() => {
    const reread = () => { setValue({ name: null, store: null }); setAgain((n) => n + 1); };
    named.add(reread);
    return () => { named.delete(reread); };
  }, []);
  useEffect(() => {
    let alive = true;
    if (session || !me) {
      me = hasSession().then((yes) => (yes ? readMe() : null)).then((s) => ({ name: s?.me?.name ?? null, store: s?.link ?? null }))
        .catch(() => ({ name: null, store: null }));
    }
    void me.then((m) => { if (alive) setValue(m); });
    return () => { alive = false; };
  }, [session, again]);
  return value;
}

/** Whether someone is signed in on this device (for the front door's «طلباتي»). */
export function useSignedIn() {
  const [yes, setYes] = useState(false);
  useEffect(() => {
    if (!canOrder()) return;
    let alive = true;
    void hasSession().then((v) => { if (alive) setYes(v); });
    return () => { alive = false; };
  }, []);
  return yes;
}
