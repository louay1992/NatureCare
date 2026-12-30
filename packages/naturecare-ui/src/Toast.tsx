// Toasts: short confirmations and warnings that do not interrupt. They drop in from the top under the status bar,
// stack up to three, carry an animated state icon, an optional action (e.g. «تراجع») and leave faster than they came.
// Tap to dismiss; screen readers hear them politely. Problems stay until dismissed when they carry an action.
// Reduce Motion: no drop and no scale; a card fades in over 180ms (duration.feedback) and out over 120ms
// (duration.press), so it never blinks in or vanishes under the finger.
//
// Where they are drawn: the host passes the status bar's height as `topInset` (the kit has no safe-area dependency),
// and the stack sits `toastTop(topInset)` from the top of its layer. The provider draws it in the root window. A React
// Native Modal is a window of its own on Android and a fixed portal above #root on the web, so every Modal that can be
// open while a toast fires mounts a `ToastLayer` as its last child: the most recently mounted layer draws the stack and
// the root steps aside, and when that Modal closes the root (or the Modal under it) takes the stack back. The items
// live in the provider, so a toast shown inside a sheet outlives the sheet, and a card that changes host keeps its
// clock (toast.ts): no second drop-in, no fresh timer.
import React, { createContext, useCallback, useContext, useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { Animated, Platform, Pressable, View } from "react-native";
import { Text } from "./internal";
import { landRun } from "./readableFade";
import { StateGlyph } from "./StateGlyph";
import { duration, ease, native } from "./motion";
import { meaningColors, useReduceMotion, useUITheme, type Meaning } from "./theme";
import { activeLayer, addLayer, removeLayer, toastClock, toastTop, wordOf, wordStays, type ToastHost } from "./toast";
import { kitShadow } from "./shadow";
import type { Feet } from "./leaf/feet";
import { LeafToast, type News } from "./leaf/News";

export type ToastInput = { title: string; message?: string; meaning?: Meaning; action?: { label: string; onPress: () => void }; durationMs?: number;
  /** One subject, one card: a toast with the same key takes the place of the one on screen (its words and its clock), with no
   *  second entrance and never a stack of the same news. */
  key?: string;
  /** Drops the notice this far below the top (a hint about the screen, kept under its header's Back and title). */
  below?: number };
type Item = ToastInput & { id: number; shownAt: number; /** It took another's place: new words, read out although its card never moved. */ renewed?: boolean };
type Api = { show: (toast: ToastInput) => number; dismiss: (id: number) => void };
/** What a card has been through, across the hosts it is drawn in: drawn once (no second entrance), or on its way out. */
type Marks = Map<number, "drawn" | "leaving">;
/** Where the leaf's word stands: over the foot, or under the phone's upper edge. */
type Place = { at: "foot" | "head"; inset: number; aside?: number; feet?: Feet };
type Host = { items: Item[]; dismiss: (id: number) => void; topInset: number; marks: Marks; active: ToastHost;
  register: (id: number) => void; unregister: (id: number) => void };

const ToastContext = createContext<Api>({ show: () => 0, dismiss: () => {} });
export const useToast = () => useContext(ToastContext);
// Internal: the layers inside Modals read the provider's items and inset from here. Not exported from the kit.
const ToastHostContext = createContext<Host | null>(null);

export function ToastProvider({ children, topInset = 0, place, quiet = false, onShow }: { children: ReactNode; topInset?: number;
  /** With the kit's leaf: where the word stands while no window lies over the app. */ place?: Place;
  /** The app says a word of its own there now: one at a time. */ quiet?: boolean; onShow?: () => void }) {
  const [items, setItems] = useState<Item[]>([]), one = !!useUITheme().leaf, said = useRef(onShow);
  useEffect(() => { said.current = onShow; });
  if (quiet && items.length) setItems([]);
  const [layers, setLayers] = useState<number[]>([]);
  const next = useRef(1);
  const marks = useRef<Marks>(new Map()).current;
  const dismiss = useCallback((id: number) => setItems(list => list.filter(item => item.id !== id)), []);
  const show = useCallback((toast: ToastInput) => {
    const id = next.current++;
    const item = { ...toast, id, shownAt: Date.now() };
    said.current?.();
    setItems(list => {
      if (one) return [item];
      const at = toast.key === undefined ? -1 : list.findIndex(other => other.key === toast.key);
      if (at < 0) return [...list.slice(-2), item];
      if (marks.get(list[at].id) === "drawn") marks.set(id, "drawn");
      return list.map((other, i) => (i === at ? { ...item, renewed: true } : other));
    });
    return id;
  }, [marks, one]);
  // A card pushed out of the stack of three, or dismissed, forgets its marks.
  useEffect(() => { for (const id of marks.keys()) if (!items.some(item => item.id === id)) marks.delete(id); }, [items, marks]);
  const register = useCallback((id: number) => setLayers(list => addLayer(list, id)), []);
  const unregister = useCallback((id: number) => setLayers(list => removeLayer(list, id)), []);
  const active = activeLayer(layers);
  const api = useMemo(() => ({ show, dismiss }), [show, dismiss]);
  const host = useMemo<Host>(() => ({ items, dismiss, topInset, marks, active, register, unregister }), [items, dismiss, topInset, marks, active, register, unregister]);
  return (
    <ToastContext.Provider value={api}>
      <ToastHostContext.Provider value={host}>
        {children}
        {active === "root" && <ToastStack host={host} place={place} />}
      </ToastHostContext.Provider>
    </ToastContext.Provider>
  );
}

let nextLayer = 1;

/**
 * Draws the toasts inside a Modal, above its content. Mount it as the last child of every Modal that can be open while
 * a toast fires (a sheet, a full-screen viewer, a celebration). It uses the provider's own `topInset`: Modals start at
 * the top of the screen as the root does (Android edge-to-edge in React Native 0.88, `statusBarTranslucent` where it
 * is set, a full-screen presentation on iOS, a fixed portal on the web), so the same status bar height applies. Outside
 * a ToastProvider it draws nothing.
 */
export function ToastLayer({ feet, edge = 0 }: { /** With the kit's leaf: the feet of what it lies over. */ feet?: Feet; /** The phone's lower edge, where there is no foot. */ edge?: number }) {
  const host = useContext(ToastHostContext);
  const [id] = useState(() => nextLayer++);
  const register = host?.register, unregister = host?.unregister;
  // A layout effect, so the root steps aside in the same frame the Modal first paints: no toast flickers behind it.
  useLayoutEffect(() => {
    if (!register || !unregister) return;
    register(id);
    return () => unregister(id);
  }, [id, register, unregister]);
  if (!host || host.active !== id) return null;
  return <ToastStack host={host} place={{ at: "foot", inset: edge + 18, feet }} />;
}

/** The leaf's word: the last one said, for as long as it stays, in whichever window lies on top. */
function LeafWord({ host, place }: { host: Host; place: Place }) {
  const item = host.items[host.items.length - 1], { dismiss, marks } = host, [settled] = useState(() => !!item && marks.has(item.id));
  const news = useMemo<News | null>(() => (item ? { ...wordOf(item), action: item.action && { label: item.action.label, onPress: () => { dismiss(item.id); item.action?.onPress(); } } } : null), [item, dismiss]);
  useEffect(() => {
    if (!item) return;
    marks.set(item.id, "drawn");
    const timer = setTimeout(() => dismiss(item.id), Math.max(0, wordStays(item) - (Date.now() - item.shownAt)));
    return () => clearTimeout(timer);
  }, [item, dismiss, marks]);
  return <LeafToast news={news} settled={settled} {...place} />;
}

// In a wide browser window the stack keeps a phone's width, centred over the app's column, so a short confirmation
// never turns into a strip across the whole screen; on a phone it still spans the width, 12 px from each edge.
const webItem = Platform.OS === "web" ? { width: "100%" as const, maxWidth: 560, alignSelf: "center" as const } : null;

function ToastStack({ host, place }: { host: Host; place?: Place }) {
  if (useUITheme().leaf) return <LeafWord host={host} place={place ?? { at: "head", inset: toastTop(host.topInset) }} />;
  return (
    <View pointerEvents="box-none" style={{ position: "absolute", top: toastTop(host.topInset), left: 12, right: 12, gap: 8, zIndex: 1000, elevation: 1000 }}>
      {host.items.map(item => (
        <View key={item.id} pointerEvents="box-none" style={[webItem, item.below ? { marginTop: item.below } : undefined]}>
          <ToastCard item={item} marks={host.marks} dismiss={host.dismiss} />
        </View>
      ))}
    </View>
  );
}

function ToastCard({ item, marks, dismiss }: { item: Item; marks: Marks; dismiss: (id: number) => void }) {
  const theme = useUITheme();
  const reduced = useReduceMotion();
  const meaning = item.meaning || "done";
  const colors = meaningColors(theme, meaning);
  const sticky = meaning === "problem" && !!item.action;
  // Read once per mount: a card drawn before (in another layer) arrives already in place and finishes its own time.
  const [clock] = useState(() => toastClock({ shownAt: item.shownAt, total: sticky ? null : item.durationMs ?? duration.toast, now: Date.now(),
    drawn: marks.has(item.id) }));
  const enter = useRef(new Animated.Value(clock.entered ? 1 : 0)).current;
  const leaving = useRef(false);
  // Stable across the stack's re-renders, so a new toast arriving never restarts the timers of the ones above it.
  const onDone = useCallback(() => dismiss(item.id), [dismiss, item.id]);
  const leave = useCallback(() => {
    if (leaving.current) return;
    leaving.current = true;
    marks.set(item.id, "leaving");
    landRun(Animated.timing(enter, { toValue: 0, duration: reduced ? duration.press : duration.exit, easing: ease.out, useNativeDriver: native }), onDone, duration.exit);
  }, [enter, onDone, reduced, marks, item.id]);
  useEffect(() => {
    // It was tapped away just as its host changed: finish leaving rather than come back.
    if (marks.get(item.id) === "leaving") { onDone(); return; }
    marks.set(item.id, "drawn");
    // It lands readable even if its fade never reports; once it is leaving, nothing brings it back.
    const ms = reduced ? duration.feedback : duration.enter;
    const settle = clock.entered ? undefined
      : landRun(Animated.timing(enter, { toValue: 1, duration: ms, easing: ease.out, useNativeDriver: native }), () => { if (!leaving.current) enter.setValue(1); }, ms);
    const timer = clock.remaining == null ? undefined : setTimeout(leave, clock.remaining);
    return () => { if (timer) clearTimeout(timer); settle?.(); };
  }, [enter, leave, reduced, clock, marks, item.id, onDone]);
  return (
    // Announced once: a card that only changed host (a sheet opened or closed) is not read out a second time.
    <Animated.View accessibilityLiveRegion={clock.entered && !item.renewed ? "none" : "polite"} accessibilityRole={clock.entered && !item.renewed ? undefined : "alert"} style={{
      opacity: enter,
      transform: [{ translateY: enter.interpolate({ inputRange: [0, 1], outputRange: [reduced ? 0 : -24, 0] }) },
        { scale: enter.interpolate({ inputRange: [0, 1], outputRange: [reduced ? 1 : 0.96, 1] }) }],
      backgroundColor: theme.window ?? theme.surface, borderRadius: theme.radius.md, borderCurve: "continuous", borderWidth: 1, borderColor: theme.frame ?? theme.line, boxShadow: kitShadow.toast,
    }}>
      <Pressable onPress={leave} accessibilityHint="اضغط للإخفاء" style={{ flexDirection: "row-reverse", alignItems: "center", gap: 10, paddingVertical: 12, paddingHorizontal: 14 }}>
        <View style={{ width: 34, height: 34, borderRadius: 17, backgroundColor: colors.fill, alignItems: "center", justifyContent: "center" }}>
          <StateGlyph meaning={meaning} size={22} />
        </View>
        <View style={{ flex: 1, minWidth: 0 }}>
          <Text numberOfLines={2} style={{ color: theme.ink, fontFamily: theme.font.bold, fontWeight: theme.font.bold ? theme.font.boldWeight : "700", fontSize: 15, lineHeight: 22, textAlign: "right", writingDirection: "rtl" }}>{item.title}</Text>
          {!!item.message && <Text numberOfLines={3} style={{ color: theme.inkSoft, fontFamily: theme.font.regular, fontSize: 13, lineHeight: 20, textAlign: "right", writingDirection: "rtl" }}>{item.message}</Text>}
        </View>
        {item.action && (
          <Pressable accessibilityRole="button" testID="toast-action" hitSlop={8} onPress={() => { item.action?.onPress(); leave(); }}
            // 44 for a finger; the margins keep the toast as tall as it was with 40.
            style={({ pressed }) => ({ minHeight: 44, minWidth: 44, marginVertical: -2, paddingHorizontal: 12, borderRadius: theme.radius.sm, justifyContent: "center",
              backgroundColor: pressed ? colors.fill : "transparent", transform: [{ scale: pressed ? 0.97 : 1 }] })}>
            <Text style={{ color: colors.ink, fontFamily: theme.font.bold, fontWeight: theme.font.bold ? theme.font.boldWeight : "700", fontSize: 14 }}>{item.action.label}</Text>
          </Pressable>
        )}
      </Pressable>
    </Animated.View>
  );
}
