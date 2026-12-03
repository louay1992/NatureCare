// The React side of the icon family: which style is chosen, the account's entrance memory, real visits, whether the app
// is in front, and the reduced-motion setting. The icons read these; screens only pass a visit key.
import React, { useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore } from "react";
import { AppState } from "react-native";
import { useAppearance } from "../Theme";
import { useReducedMotionSetting } from "../motion";
import { entranceMemory } from "./memory";
import { resetIconSignals, type Signal } from "./signals";
import { iconTiming } from "./tokens";

/** «كلاسيكي» (default) or «متحرّك وتفاعلي», from her appearance (a preview while the appearance sheet is open). */
export const useIconStyle = () => useAppearance().icons;

/** The signed-in app sits inside this (Shell): the entrance memory belongs to the account, the icon signals are
 *  forgotten when the account goes, and switching the style never replays every icon's entrance at once. */
export function IconRuntime({ owner, children }: { owner: string; children: React.ReactNode }) {
  const style = useIconStyle();
  // Layout effects run before any icon's (passive) entrance effect, so the account and the quiet window are in place.
  useLayoutEffect(() => {
    entranceMemory.setAccount(owner);
    return () => { resetIconSignals(); };
  }, [owner]);
  const shown = useRef(style);
  useLayoutEffect(() => {
    if (shown.current === style) return;
    shown.current = style;
    entranceMemory.quiet(iconTiming.quietAfterSwitch);
  }, [style]);
  return <>{children}</>;
}

/** Reads a signal (signals.ts) and re-renders when it changes. */
export function useSignal<T>(signal: Signal<T>): T {
  return useSyncExternalStore(signal.subscribe, signal.get, signal.get);
}

/** False while the app is in the background (or the browser tab is hidden): icons stop and settle, loops end. */
export function useAppActive() {
  const [active, setActive] = useState(() => AppState.currentState == null || AppState.currentState === "active" || AppState.currentState === "unknown");
  useEffect(() => {
    const listener = AppState.addEventListener("change", (state) => setActive(state === "active"));
    return () => listener.remove();
  }, []);
  return active;
}

/** Counts real visits of a place: 1 the first time `here` is true, +1 each time she comes back to it. 0 while away. */
export function useVisit(here: boolean) {
  const [state, setState] = useState({ here, count: here ? 1 : 0 });
  if (state.here !== here) setState({ here, count: here ? state.count + 1 : state.count });
  return here ? state.count : 0;
}

/** Runs `enter` once per (visit, item): never again for a re-render, a refresh, a sheet closing or a style switch. */
export function useEntrance(visit: string | undefined, item: string, enter: () => void) {
  const latest = useRef(enter);
  useEffect(() => { latest.current = enter; });
  useEffect(() => {
    if (!visit) return;
    if (entranceMemory.claim(visit, item)) latest.current();
  }, [visit, item]);
}

/** A list row: enters the first time it becomes visible in the visit, once; never for rows off screen, never again when
 *  she scrolls away and back. */
export function useFirstVisible(visit: string | undefined, item: string, visible: boolean, enter: () => void) {
  const latest = useRef(enter);
  useEffect(() => { latest.current = enter; });
  useEffect(() => {
    if (!visit || !visible) return;
    if (entranceMemory.claim(visit, item)) latest.current();
  }, [visit, item, visible]);
}

/** What every animated icon needs to decide how to move. */
export function useIconMotion() {
  const reduced = useReducedMotionSetting();
  const active = useAppActive();
  return { reduced, active };
}
