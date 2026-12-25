// Her notifications as this page holds them: one copy for the bells, the centre and the word said when something arrives.
// Read from the server when the page opens, on every return to it, back online, when the conversation's count moves, and
// every half minute while she looks (customer_notices answers «same» to what the page already has). The last list is kept
// on the device under her own user id, so the centre opens on it at once; signing out forgets it (storage.forgetCarts).
//
//   off      this build takes no orders, or its server has no notices yet: no bell is drawn, and it is not asked again
//   guest    nobody is signed in: a plain bell, and the centre says what would be in it
//   loading  her first list is on its way · ready · failed (nothing to show, and why)
import { useSyncExternalStore } from "react";
import { AccountError, rpc, storedUser } from "./account";
import { canOrder } from "./config";
import { onOnline, onReturn, visible } from "./device";
import { joinNotices, NOTICES_PAGE, type Notice } from "./notices";
import { load, save } from "./storage";

export type NoticeState = {
  phase: "off" | "guest" | "loading" | "ready" | "failed"; unread: number; list?: Notice[];
  /** What was last read could not be read again; the list is the one before. */ problem?: string;
  older: "idle" | "loading" | "failed" | "end"; busy: boolean;
};
const KEY = "naturecare.customer.notices.", EVERY_MS = 30_000;
const EMPTY: NoticeState = { phase: "loading", unread: 0, older: "idle", busy: false };
let state: NoticeState = canOrder() ? EMPTY : { ...EMPTY, phase: "off" };
let user: string | null = null, stamp: string | null = null, fresh: Notice[] = [], past: Notice[] = [];
/** Changes of hers in hand: a list read before one of them must not undo it. */
let turn = 0, reading: Promise<void> | null = null, again = false;

const listeners = new Set<() => void>();
const say = (next: Partial<NoticeState>) => { state = { ...state, ...next }; listeners.forEach((fn) => fn()); };
const subscribe = (fn: () => void) => { listeners.add(fn); return () => { listeners.delete(fn); }; };
export const useNotices = () => useSyncExternalStore(subscribe, () => state, () => state);
export const noticesNow = () => state;

const missing = (error: unknown) => error instanceof AccountError && /Could not find the function|schema cache|PGRST202/i.test(error.code);
const words = (error: unknown) => (error instanceof AccountError && error.code === "offline" ? error.message : "تعذّرت قراءة إشعاراتك الآن.");
const show = (unread: number, extra: Partial<NoticeState> = {}) => say({ phase: "ready", unread, list: joinNotices(fresh, past), problem: undefined, ...extra });
const keep = () => { if (user) void save(KEY + user, JSON.stringify({ unread: state.unread, stamp, notices: fresh })); };

/** She left this device, or someone else came: nothing of hers stays on the page. */
export function forgetNotices() {
  if (state.phase === "off" || (state.phase === "guest" && !user)) return;
  turn++; user = null; stamp = null; fresh = []; past = [];
  state = EMPTY;
  say({ phase: "guest" });
}

async function read() {
  const now = await storedUser();
  if (!now) { if (user || state.phase !== "guest") { turn++; user = null; stamp = null; fresh = []; past = []; state = EMPTY; say({ phase: "guest" }); } return; }
  if (now !== user) {
    turn++; user = now; stamp = null; fresh = []; past = [];
    state = EMPTY;
    say({});
    const kept = await load(KEY + now);
    try {
      const value = kept ? JSON.parse(kept) as { unread: number; stamp: string; notices: Notice[] } : null;
      if (value && user === now && Array.isArray(value.notices)) { fresh = value.notices; stamp = value.stamp; show(value.unread); }
    } catch { /* not readable: the server's answer comes */ }
  }
  const at = turn;
  try {
    const answer = await rpc<{ same?: true; stamp: string; unread: number; notices?: Notice[] }>("customer_notices", { p_stamp: stamp });
    if (user !== now) return;
    if (at !== turn) { again = true; return; }
    if (answer.notices) {
      // What she loaded further back stays while the two still meet; with a gap between them it is loaded again.
      const end = answer.notices[answer.notices.length - 1], last = fresh[fresh.length - 1];
      past = end && answer.notices.length === NOTICES_PAGE && last && end.created_at > (fresh[0]?.created_at ?? "") ? [] : joinNotices(fresh, past).filter((n) => !!end && n.created_at < end.created_at);
      fresh = answer.notices;
    }
    stamp = answer.stamp;
    const more = fresh.length >= NOTICES_PAGE;
    show(answer.unread, { older: !more ? "end" : state.older === "end" && past.length ? "end" : state.older === "loading" ? "loading" : "idle" });
    keep();
  } catch (error) {
    if (user !== now) return;
    if (missing(error)) { say({ phase: "off" }); return; }
    if (error instanceof AccountError && /CUSTOMER_REQUIRED/.test(error.code)) { forgetNotices(); return; }
    say(state.list ? { problem: words(error) } : { phase: "failed", problem: words(error) });
  }
}

/** Reads again. One call at a time: another asked meanwhile runs once after it. */
export function refreshNotices(): Promise<void> {
  if (state.phase === "off") return Promise.resolve();
  if (reading) { again = true; return reading; }
  reading = read().catch(() => undefined).finally(() => { reading = null; if (again) { again = false; void refreshNotices(); } });
  return reading;
}

/** While the app is on screen (Router): the reading of it. */
export function followNotices() {
  if (state.phase === "off") return () => undefined;
  void refreshNotices();
  const stops = [onReturn(() => void refreshNotices()), onOnline(() => void refreshNotices())];
  const timer = setInterval(() => { if (visible() && user) void refreshNotices(); }, EVERY_MS);
  return () => { clearInterval(timer); stops.forEach((stop) => stop()); };
}

export async function olderNotices() {
  const list = state.list ?? [], last = list[list.length - 1], who = user;
  if (!last || state.older === "loading") return;
  say({ older: "loading" });
  try {
    const page = await rpc<Notice[]>("customer_notices_older", { p_before: last.created_at, p_id: last.id });
    if (user !== who) return;
    const known = new Set(joinNotices(fresh, past).map((n) => n.id));
    past = [...past, ...page.filter((n) => !known.has(n.id))];
    show(state.unread, { older: page.length < NOTICES_PAGE ? "end" : "idle" });
  } catch { if (user === who) say({ older: "failed" }); }
}

/** Marks read here at once and on the server; a refusal brings the server's list back. */
async function settle(which: (n: Notice) => boolean, params: { p_notice: string | null; p_order: string | null; p_until: string | null }) {
  const who = user, at = new Date().toISOString();
  const hit = (state.list ?? []).filter((n) => !n.read_at && which(n)).length;
  const mark = (list: Notice[]) => list.map((n) => (!n.read_at && which(n) ? { ...n, read_at: at } : n));
  turn++;
  fresh = mark(fresh); past = mark(past);
  show(Math.max(0, state.unread - hit));
  try {
    const answer = await rpc<{ unread: number }>("customer_read_notices", params);
    if (user !== who) return true;
    turn++;
    // The page's stamp is the server's of a moment ago: the next read brings the settled one.
    show(answer.unread); keep();
    return true;
  } catch (error) {
    if (user !== who) return false;
    stamp = null;
    await refreshNotices();
    if (user === who && state.phase === "ready") say({ problem: error instanceof AccountError && error.code === "offline" ? error.message : "تعذّر تعليم الإشعارات كمقروءة. حاول مجدداً." });
    return false;
  }
}
export const readNotice = (id: string) => void settle((n) => n.id === id, { p_notice: id, p_order: null, p_until: null });
/** She is looking at the order: what it told her is read. */
export const readOrderNotices = (order: string) => {
  if (state.list?.some((n) => n.order_id === order && !n.read_at)) void settle((n) => n.order_id === order, { p_notice: null, p_order: order, p_until: null });
};
/** Every notice up to the newest one on her screen: one that arrives meanwhile stays unread. */
export async function readAllNotices() {
  const until = state.list?.[0]?.created_at;
  if (!until || state.busy) return;
  say({ busy: true });
  try { await settle((n) => n.created_at <= until, { p_notice: null, p_order: null, p_until: until }); } finally { say({ busy: false }); }
}
