// What the investment screens share while the app is open: the gate's last answer per account, the home read in this
// session (shown at once on a return visit and refreshed quietly), whether this account ever saw the section open on
// this phone, and her choice to hide the wallet's amounts. Nothing here is a balance of its own: every figure is the
// server's, and a failed refresh marks the copy as not current instead of dropping it.
import type { InvestLayout } from "../storefront/preferences";
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import { AppState } from "react-native";
import { vault } from "../vault";
import { readHome } from "./api";
import { gateView, investGateKey, investHideKey, type Gate, type GateView } from "./gate";
import type { InvestRoute } from "./routes";
import type { OpenHome } from "./types";
import { recentConfirmation } from "./view";

const homes = new Map<string, OpenHome>();
const seenOpen = new Map<string, boolean>();
const hides = new Map<string, boolean>();
// Deposits whose confirmation this phone has already marked, per account: known before any screen paints, so a
// receipt decides at its first frame whether it is news (the drawn check) or simply a receipt.
const confirmedSeen = new Map<string, Set<string>>();
const confirmedKey = (owner: string) => "invest.seen.deposits." + owner;
const watchers = new Set<() => void>();
const announce = () => watchers.forEach((watch) => watch());

/** Logout: nothing of this account's wallet stays in memory for the next one. */
export function forgetInvest(owner: string) {
  homes.delete(owner); seenOpen.delete(owner); hides.delete(owner); confirmedSeen.delete(owner);
  announce();
}
/** Reads, once per account, what this phone remembers (was the section open, are amounts hidden). Called at sign-in,
 * long before she reaches the tab, so the tab knows at its first frame whether to draw the introduction or the hub. */
export async function primeInvest(owner: string) {
  if (seenOpen.has(owner)) return;
  const [seen, hide, marked] = await Promise.all([
    vault.get<boolean>(investGateKey(owner)).catch(() => null),
    vault.get<boolean>(investHideKey(owner)).catch(() => null),
    vault.get<unknown>(confirmedKey(owner)).catch(() => null),
  ]);
  if (!confirmedSeen.has(owner)) confirmedSeen.set(owner, new Set(Array.isArray(marked) ? marked.filter((id): id is string => typeof id === "string") : []));
  if (!seenOpen.has(owner)) seenOpen.set(owner, seen === true);
  if (!hides.has(owner)) hides.set(owner, hide === true);
  announce();
}

/** Whether this deposit's confirmation is news on this phone: confirmed within the last hour (the server's own time)
 * and not marked here before. Unknown (the phone's memory is not read yet) counts as not news: nothing is celebrated
 * on a guess, and nothing twice. */
export function confirmationIsNews(owner: string, id: string, confirmedAt: string | null | undefined, now: number): boolean {
  const seen = confirmedSeen.get(owner);
  return !!seen && !seen.has(id) && recentConfirmation(confirmedAt, now);
}
export function markConfirmationSeen(owner: string, id: string) {
  const seen = confirmedSeen.get(owner) ?? new Set<string>();
  if (seen.has(id)) return;
  seen.add(id);
  confirmedSeen.set(owner, seen);
  void vault.set(confirmedKey(owner), [...seen].slice(-100)).catch(() => {});
}

function useWatch() {
  const [, setTurn] = useState(0);
  useEffect(() => {
    const watch = () => setTurn((n) => n + 1);
    watchers.add(watch);
    return () => { watchers.delete(watch); };
  }, []);
}

export type GateReading = {
  view: GateView; gate: Gate | undefined; home: OpenHome | undefined;
  /** The copy shown is older than the last attempt to read (the refresh failed). */
  stale: boolean; loading: boolean; refresh: () => Promise<Gate>;
};

/** The gate for this account: asks `invest_home()` when mounted and whenever `turn` changes. */
export function useInvestGate(owner: string, turn = 0): GateReading {
  useWatch();
  const [gate, setGate] = useState<Gate | undefined>(undefined);
  // The `turn` the latest answer belongs to, and whether she asked for a refresh by hand: together they say «loading».
  const [answered, setAnswered] = useState(-1);
  const [asking, setAsking] = useState(false);
  const alive = useRef(true);
  const flight = useRef(0);
  const turnNow = useRef(turn);
  useEffect(() => { turnNow.current = turn; });
  useEffect(() => { alive.current = true; return () => { alive.current = false; }; }, []);
  const ask = useCallback(async (forTurn: number) => {
    const mine = ++flight.current;
    await primeInvest(owner);
    const next = await readHome();
    if (next.k === "open") {
      homes.set(owner, next.home);
      if (!seenOpen.get(owner)) { seenOpen.set(owner, true); void vault.set(investGateKey(owner), true).catch(() => {}); }
    } else if (next.k === "off" || next.k === "ineligible") {
      homes.delete(owner);
      if (seenOpen.get(owner)) { seenOpen.set(owner, false); void vault.remove(investGateKey(owner)).catch(() => {}); }
    }
    if (alive.current && mine === flight.current) { setGate(next); setAnswered(forTurn); setAsking(false); }
    announce();
    return next;
  }, [owner]);
  useEffect(() => { void ask(turn); }, [ask, turn]);
  const refresh = useCallback(() => { setAsking(true); return ask(turnNow.current); }, [ask]);
  const home = gate?.k === "open" ? gate.home : homes.get(owner);
  return { view: gateView(gate, seenOpen.get(owner) === true, !!home), gate, home, stale: gate?.k === "error" && !!home, loading: asking || answered !== turn, refresh };
}

/** Whether this account last read the section as open (for the tab's spoken hint; no call is made). */
export function useInvestOpen(owner: string) {
  useWatch();
  return seenOpen.get(owner) === true;
}

/** Her own switch for the wallet's amounts, kept per account on this phone. */
export function useInvestHide(owner: string, forced: boolean) {
  useWatch();
  const own = hides.get(owner) === true;
  const toggle = useCallback(() => {
    const next = !(hides.get(owner) === true);
    hides.set(owner, next);
    void (next ? vault.set(investHideKey(owner), true) : vault.remove(investHideKey(owner))).catch(() => {});
    announce();
  }, [owner]);
  return { hidden: forced || own, own, forced, toggle };
}

/** True while the app is in the foreground: waiting loops stop in the background. */
export function useForeground() {
  const [active, setActive] = useState(AppState.currentState !== "background");
  useEffect(() => {
    const listener = AppState.addEventListener("change", (state) => setActive(state === "active"));
    return () => listener.remove();
  }, []);
  return active;
}

export type InvestNav = {
  push: (route: InvestRoute) => void;
  pop: () => void;
  replace: (route: InvestRoute) => void;
  returnTo: (route: InvestRoute) => void;
  /** Back to the start: the hub when the section is rooted at it (a supervisor), otherwise out to where she came from
   * (the «استثماري» tab of NatureCare Plus, or the financial wallet). */
  exit: () => void;
};
export type InvestSession = {
  owner: string;
  home: OpenHome;
  stale: boolean;
  /** Amounts are hidden (the app's setting, the wallet lock, or her own switch on the wallet card). */
  hidden: boolean;
  /** A money write asks for the device's confirmation first (the payout lock). */
  requireVerification: boolean;
  /** Grows after every write the server confirmed: a list that comes back into view re-reads itself. */
  stamp: number;
  /** A write was confirmed: refresh the home and tell the lists. */
  changed: () => void;
  refreshHome: () => Promise<void>;
  /** The section is switched off and she has nothing in it: only a transfer receipt opened from her financial
   * statement is shown (the server keeps receipts readable). No figure of the wallet exists in this session. */
  receiptOnly?: boolean;
  /** The title of the `nav.exit` action on a receipt («العودة إلى استثماري», or to the financial wallet). */
  homeTitle: string;
  /** «بطاقات» or «قائمة» for «استثماري المختار» and «الفرص الجماعية» (one choice per account, «طريقة عرض الاستثمار»);
   * null while her preferences are read (the screens show their skeleton). */
  layout: InvestLayout | null;
  setLayout: (next: InvestLayout) => void;
  nav: InvestNav;
};

const Session = createContext<InvestSession | null>(null);
export const InvestProvider = Session.Provider;
export function useInvest(): InvestSession {
  const value = useContext(Session);
  if (!value) throw Error("investment screen outside its section");
  return value;
}

/** Whether this screen is the one in view (screens under it stay mounted with their place, but do no work). */
const Focus = createContext(true);
export const FocusProvider = Focus.Provider;
export const useFocused = () => useContext(Focus);

/** Back, asked of the screen in view first: returning true means the screen used it (a step back inside a flow, or a
 * refusal while an operation is being sent). */
export type BackGuard = () => boolean;
// Several guards can be alive on one screen (a page and the form inside it): the newest is asked first.
const Guard = createContext<(guard: BackGuard) => () => void>(() => () => {});
export const GuardProvider = Guard.Provider;
export function useBackGuard(guard: BackGuard) {
  const register = useContext(Guard);
  const focused = useFocused();
  const latest = useRef(guard);
  useEffect(() => { latest.current = guard; });
  useEffect(() => {
    if (!focused) return;
    const own: BackGuard = () => latest.current();
    return register(own);
  }, [focused, register]);
}

export type Loaded<T> = { data: T | undefined; error: string; connection: boolean; loading: boolean; refreshing: boolean; reload: () => Promise<void>; set: (data: T) => void };
/**
 * Reads something for a screen: a skeleton on the first load, content kept during a refresh and after a failed one,
 * and a quiet re-read when the screen comes back into view after a confirmed write (`stamp` grew meanwhile).
 * `deps` are plain values (an id, a tab, a filter key): a change of them is a new question, and the old answer is
 * never shown for it.
 */
export function useLoaded<T>(read: () => Promise<T>, deps: unknown[]): Loaded<T> {
  const { stamp } = useInvest();
  const focused = useFocused();
  const question = deps.map((dep) => String(dep)).join("\u0001");
  const [box, setBox] = useState<{ question: string; data: T | undefined; error: string; connection: boolean }>({ question, data: undefined, error: "", connection: false });
  const [asked, setAsked] = useState(false);
  const alive = useRef(true);
  const flight = useRef(0);
  const readAt = useRef(-1);
  const stampNow = useRef(stamp);
  const reader = useRef(read);
  useEffect(() => { reader.current = read; stampNow.current = stamp; });
  useEffect(() => { alive.current = true; return () => { alive.current = false; }; }, []);
  const fetchNow = useCallback(async (forQuestion: string) => {
    const mine = ++flight.current;
    try {
      const data = await reader.current();
      if (alive.current && mine === flight.current) { setBox({ question: forQuestion, data, error: "", connection: false }); setAsked(false); }
    } catch (problem) {
      const failure = problem as { message?: string; connection?: boolean };
      if (alive.current && mine === flight.current) {
        setBox((current) => ({ question: forQuestion, data: current.question === forQuestion ? current.data : undefined,
          error: failure.message || "تعذّر التحميل. أعيدي المحاولة.", connection: !!failure.connection }));
        setAsked(false);
      }
    }
  }, []);
  // The first read, and a new read when what is asked for changes (a filter, a tab).
  useEffect(() => { readAt.current = stampNow.current; void fetchNow(question); }, [question, fetchNow]);
  // Back in view after a confirmed write: a quiet re-read.
  useEffect(() => {
    if (!focused || readAt.current === stamp || readAt.current < 0) return;
    readAt.current = stamp;
    void fetchNow(question);
  }, [focused, stamp, question, fetchNow]);
  const mine = box.question === question;
  const data = mine ? box.data : undefined;
  const error = mine ? box.error : "";
  const connection = mine && box.connection;
  // She asked again by hand: the failure clears (the skeleton returns for a first read), content stays during a refresh.
  const reload = useCallback(() => {
    setBox((current) => (current.question === question ? { ...current, error: "" } : current));
    setAsked(true);
    return fetchNow(question);
  }, [question, fetchNow]);
  const set = useCallback((next: T) => setBox({ question, data: next, error: "", connection: false }), [question]);
  const loading = data === undefined && !error;
  const refreshing = asked && data !== undefined;
  return useMemo(() => ({ data, error, connection, loading, refreshing, reload, set }), [data, error, connection, loading, refreshing, reload, set]);
}
