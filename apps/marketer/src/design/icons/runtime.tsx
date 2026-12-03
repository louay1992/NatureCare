// The React side of the icon family: which style is chosen, the account's entrance memory, real visits, whether the app
// is in front, and the reduced-motion setting. The icons read these; screens only pass a visit key.
import React, { useEffect, useLayoutEffect, useRef, useSyncExternalStore } from "react";
import { AppState } from "react-native";
import { useAppearance } from "../Theme";
import { useReducedMotionSetting } from "../motion";
import { entranceMemory, visitTracker } from "./memory";
import { createSignal, resetIconSignals, type Signal } from "./signals";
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
    return () => { resetIconSignals(); visitTracker.clear(); };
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

// One app-state listener for every animated icon (not one per icon).
const isActive = (state: string | null | undefined) => state == null || state === "active" || state === "unknown";
const appActive = createSignal(isActive(AppState.currentState));
let appStateUsers = 0;
let appStateListener: { remove: () => void } | null = null;
function watchAppState(listener: () => void) {
  const stop = appActive.subscribe(listener);
  appStateUsers += 1;
  if (!appStateListener) {
    appActive.set(isActive(AppState.currentState));
    appStateListener = AppState.addEventListener("change", (state) => appActive.set(isActive(state)));
  }
  return () => {
    stop();
    appStateUsers -= 1;
    if (appStateUsers === 0) { appStateListener?.remove(); appStateListener = null; }
  };
}
/** False while the app is in the background (or the browser tab is hidden): icons stop and settle, loops end. */
export function useAppActive() {
  return useSyncExternalStore(watchAppState, appActive.get, appActive.get);
}

/** The real visit of a place ("home"): 1 after the launch, +1 when she comes back to it from the background or after
 *  half a minute away (see createVisitTracker). 0 while she is not there. */
export function useVisit(place: string, here: boolean) {
  const active = useAppActive();
  const count = useSyncExternalStore(visitTracker.subscribe, () => visitTracker.count(place), () => visitTracker.count(place));
  useEffect(() => {
    if (!active) { visitTracker.background(); return; }
    if (here) visitTracker.arrive(place);
    else visitTracker.leave(place);
  }, [place, here, active]);
  return here ? count : 0;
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
