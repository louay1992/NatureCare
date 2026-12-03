// What the investment screens share while the app is open: the gate's last answer per account, the home read in this
// session (shown at once on a return visit and refreshed quietly), whether this account ever saw the section open on
// this phone, and her choice to hide the wallet's amounts. Nothing here is a balance of its own: every figure is the
// server's, and a failed refresh marks the copy as not current instead of dropping it.
import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import { AppState } from "react-native";
import { vault } from "../vault";
import { readHome } from "./api";
import { gateView, investGateKey, investHideKey, type Gate, type GateView } from "./gate";
import type { InvestRoute } from "./routes";
import type { OpenHome } from "./types";

const homes = new Map<string, OpenHome>();
const seenOpen = new Map<string, boolean>();
const hides = new Map<string, boolean>();
const watchers = new Set<() => void>();
const announce = () => watchers.forEach((watch) => watch());

/** Logout: nothing of this account's wallet stays in memory for the next one. */
export function forgetInvest(owner: string) {
  homes.delete(owner); seenOpen.delete(owner); hides.delete(owner);
  announce();
}
/** Reads, once per account, what this phone remembers (was the section open, are amounts hidden). Called at sign-in,
 * long before she reaches the tab, so the tab knows at its first frame whether to draw the introduction or the hub. */
export async function primeInvest(owner: string) {
  if (seenOpen.has(owner)) return;
  const [seen, hide] = await Promise.all([
    vault.get<boolean>(investGateKey(owner)).catch(() => null),
    vault.get<boolean>(investHideKey(owner)).catch(() => null),
  ]);
  if (!seenOpen.has(owner)) seenOpen.set(owner, seen === true);
  if (!hides.has(owner)) hides.set(owner, hide === true);
  announce();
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
  const [loading, setLoading] = useState(true);
  const alive = useRef(true);
  const flight = useRef(0);
  useEffect(() => { alive.current = true; return () => { alive.current = false; }; }, []);
  const refresh = useCallback(async () => {
    const mine = ++flight.current;
    setLoading(true);
    await primeInvest(owner);
    const next = await readHome();
    if (next.k === "open") {
      homes.set(owner, next.home);
      if (!seenOpen.get(owner)) { seenOpen.set(owner, true); void vault.set(investGateKey(owner), true).catch(() => {}); }
    } else if (next.k === "off" || next.k === "ineligible") {
      homes.delete(owner);
      if (seenOpen.get(owner)) { seenOpen.set(owner, false); void vault.remove(investGateKey(owner)).catch(() => {}); }
    }
    if (alive.current && mine === flight.current) { setGate(next); setLoading(false); }
    announce();
    return next;
  }, [owner]);
  useEffect(() => { void refresh(); }, [refresh, turn]);
  const home = gate?.k === "open" ? gate.home : homes.get(owner);
  return { view: gateView(gate, seenOpen.get(owner) === true, !!home), gate, home, stale: gate?.k === "error" && !!home, loading, refresh };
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
  /** Leaves the section (back to NatureCare Plus, or to the supervisor's shop). */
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
const Guard = createContext<(guard: BackGuard | null) => void>(() => {});
export const GuardProvider = Guard.Provider;
export function useBackGuard(guard: BackGuard) {
  const register = useContext(Guard);
  const focused = useFocused();
  const latest = useRef(guard);
  latest.current = guard;
  useEffect(() => {
    if (!focused) return;
    const own: BackGuard = () => latest.current();
    register(own);
    return () => register(null);
  }, [focused, register]);
}

export type Loaded<T> = { data: T | undefined; error: string; connection: boolean; loading: boolean; refreshing: boolean; reload: () => Promise<void>; set: (data: T) => void };
/**
 * Reads something for a screen: a skeleton on the first load, content kept during a refresh and after a failed one,
 * and a quiet re-read when the screen comes back into view after a confirmed write (`stamp` grew meanwhile).
 */
export function useLoaded<T>(read: () => Promise<T>, deps: unknown[]): Loaded<T> {
  const { stamp } = useInvest();
  const focused = useFocused();
  const [state, setState] = useState<{ data: T | undefined; error: string; connection: boolean; loading: boolean; refreshing: boolean }>(
    { data: undefined, error: "", connection: false, loading: true, refreshing: false });
  const alive = useRef(true);
  const flight = useRef(0);
  const readAt = useRef(-1);
  const reader = useRef(read);
  reader.current = read;
  useEffect(() => { alive.current = true; return () => { alive.current = false; }; }, []);
  const load = useCallback(async (quiet: boolean) => {
    const mine = ++flight.current;
    setState((current) => ({ ...current, error: "", loading: current.data === undefined, refreshing: current.data !== undefined && !quiet }));
    try {
      const data = await reader.current();
      if (alive.current && mine === flight.current) setState({ data, error: "", connection: false, loading: false, refreshing: false });
    } catch (problem) {
      const failure = problem as { message?: string; connection?: boolean };
      if (alive.current && mine === flight.current) {
        setState((current) => ({ ...current, error: failure.message || "تعذّر التحميل. أعيدي المحاولة.", connection: !!failure.connection, loading: false, refreshing: false }));
      }
    }
  }, []);
  // The first read, and a new read when what is asked for changes (a filter, a tab).
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => { readAt.current = stamp; setState((current) => ({ ...current, data: undefined, loading: true })); void load(true); }, deps);
  useEffect(() => {
    if (!focused || readAt.current === stamp || readAt.current < 0) return;
    readAt.current = stamp;
    void load(true);
  }, [focused, stamp, load]);
  const reload = useCallback(() => load(false), [load]);
  const set = useCallback((data: T) => setState({ data, error: "", connection: false, loading: false, refreshing: false }), []);
  return useMemo(() => ({ ...state, reload, set }), [state, reload, set]);
}
