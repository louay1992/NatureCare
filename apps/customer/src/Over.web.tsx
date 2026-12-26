// Where the sheets are drawn: over the whole app, its bottom bar included, and under its toasts. A sheet drawn inside the
// page it belongs to lies under the bar, which would cover its button; it stays that page's child in everything else.
import React, { useCallback, useSyncExternalStore, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { View } from "react-native";

let host: HTMLElement | null = null;
const listeners = new Set<() => void>();
const watch = (fn: () => void) => { listeners.add(fn); return () => { listeners.delete(fn); }; };
export function OverHost() {
  const take = useCallback((node: unknown) => { host = node as HTMLElement | null; listeners.forEach((fn) => fn()); }, []);
  return <View ref={take as never} style={{ position: "absolute", top: 0, left: 0, zIndex: 40 }} />;
}
export function Over({ children }: { children: ReactNode }) {
  const at = useSyncExternalStore(watch, () => host, () => null);
  return at ? createPortal(children, at) : <>{children}</>;
}
