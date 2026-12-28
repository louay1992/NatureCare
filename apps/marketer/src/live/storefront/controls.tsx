import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import { AccessibilityInfo, Keyboard, Modal, PanResponder, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View, useWindowDimensions,
  type GestureResponderEvent, type TextStyle } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { ActionPressable } from "../../design/ActionPressable";
import { ChevronDown, ChevronRight, X, type LucideIcon } from "lucide-react-native";
import { useCollectionPalette } from "../collection/collectionPalette";
import { LinearGradient } from "expo-linear-gradient";
import { Txt } from "../../design/kit";
import { MotionIcon } from "../../design/MotionIcon";
import { BrandIcon, useIconMotion, useIconStyle, type BrandIconProps } from "../../design/icons";
import { font, radius, space, touch } from "../../design/tokens";
import { usePalette, themedStyles, useTextScale } from "../../design/Theme";
import { KeyboardFocus, type FieldRef } from "../../design/KeyboardFocus";
import { useWebBack } from "../web/history";
import { dragSurface, endTouchHere, KeyboardRoom, revealFocusedField, ToastLayer } from "@naturecare/ui";
import { claimsSheetDrag, fingerTrail, grabbedOffset, pullSpeed, sheetLeave, sheetLetGo, sheetPull } from "@naturecare/ui/src/sheetDrag";
import { LANDING_GRACE, landFade } from "@naturecare/ui/src/readableFade";
import { swallowDragClick } from "./dragClick";

import Animated, { cancelAnimation, Easing, LinearTransition, useAnimatedStyle, useSharedValue, withSpring, withTiming } from "react-native-reanimated";
import { scheduleOnRN } from "react-native-worklets";
import { timing, EASE_IN_OUT, EASE_OUT, ReduceMotion, springRelease, useReducedMotionSetting } from "../../design/motion";

export const rtlRow = { flexDirection: "row-reverse", alignItems: "center" } as const;
/** When a sheet's spring home is over, from the foot of a tall panel too (ms). */
const HOME_MS = 900;
const frameTransition = LinearTransition.duration(200).easing(EASE_IN_OUT).reduceMotion(ReduceMotion.System);

type BrandOptions = BrandIconProps extends infer P ? P extends unknown ? Omit<P, "classic" | "pressed"> : never : never;

export function IconButton({ icon, label, onPress, selected, disabled, dark, bare, filled, visual, brand, slim, ref }: {
  icon: LucideIcon;
  label: string;
  onPress: () => void;
  selected?: boolean;
  disabled?: boolean;
  dark?: boolean;
  bare?: boolean;
  filled?: boolean;
  /** Replaces the lucide icon: a drawn glyph, or a function of the press state (the animated icon family). */
  visual?: React.ReactNode | ((state: { pressed: boolean; ink: string }) => React.ReactNode);
  /** The icon in both styles (BrandIcon): «كلاسيكي» keeps exactly the lucide icon below; «متحرّك وتفاعلي» draws the family's. */
  brand?: BrandOptions;
  /** 40dp with a 4dp slop all round: still a 48dp target, in a slim row of 40dp controls (the notification centre's
   *  filters), which it must not make taller. */
  slim?: boolean;
  /** The button itself, for a screen that hands the focus back to it (the bell, when the centre it opened closes). */
  ref?: React.Ref<React.ComponentRef<typeof Pressable>>;
}) {
  const color = usePalette();
  const styles = useStyles();
  const ink = dark ? color.onHero : selected ? color.brand : color.ink;
  return (
    <ActionPressable
      ref={ref}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ selected, disabled }}
      disabled={disabled}
      onPress={onPress}
      hitSlop={slim ? 4 : undefined}
      style={({ pressed }) => [
        styles.icon,
        slim && styles.iconSlim,
        bare ? undefined : dark ? styles.iconDark : selected ? styles.iconSelected : styles.iconLight,
        (pressed || disabled) && styles.dimmed,
      ]}
    >
      {({ pressed }) => {
        const classic = <MotionIcon icon={icon} size={20} strokeWidth={1.8} color={ink} pressed={pressed}
          selected={selected} fill={filled ? ink : "none"} />;
        if (brand) return <BrandIcon {...brand} classic={{ draw: () => classic }} pressed={pressed} />;
        return (typeof visual === "function" ? visual({ pressed, ink }) : visual) ?? classic;
      }}
    </ActionPressable>
  );
}

/** The search field's × («مسح البحث»). «كلاسيكي»: shown while there is text, exactly as before. «متحرّك وتفاعلي»: a tap
 *  empties the field at once, then the × erases over the already empty field (its strokes turn a quarter while it
 *  shrinks and fades, 150 ms) and is gone; typing again brings it back whole. Reduced motion: it goes with the text. */
export function SearchClear({ query, clear }: { query: string; clear: () => void }) {
  const color = usePalette();
  const animated = useIconStyle() === "animated";
  const { reduced, active } = useIconMotion();
  const [erasing, setErasing] = useState(0);
  const gone = useSharedValue(0);
  // The × fades as it turns, holding its ink early (opacity falls with the square) so the turn reads over the field.
  const fade = useAnimatedStyle(() => {
    const g = gone.get();
    return { opacity: 1 - g * g, transform: [{ scale: 1 - 0.4 * g }] };
  });
  useEffect(() => {
    if (!erasing) return;
    // Started in the same commit as the ×'s turn (ClearGlyph's `clears`), so the two run together.
    gone.set(withTiming(1, { duration: eraseMs - 10, easing: Easing.linear, reduceMotion: ReduceMotion.System }));
    const timer = setTimeout(() => setErasing(0), eraseMs);
    return () => clearTimeout(timer);
  }, [erasing, gone]);
  useEffect(() => { if (query) { cancelAnimation(gone); gone.set(0); } }, [query, gone]);
  if (!animated) return query ? <IconButton icon={X} label="مسح البحث" onPress={clear} /> : null;
  const shown = Boolean(query);
  if (!shown && !erasing) return null;
  return (
    <Animated.View style={fade} pointerEvents={shown ? "auto" : "none"} aria-hidden={!shown} accessibilityElementsHidden={!shown}
      importantForAccessibility={shown ? "auto" : "no-hide-descendants"}>
      <IconButton icon={X} label="مسح البحث" brand={{ name: "clear", size: 20, color: color.ink, clears: erasing }} onPress={() => {
        clear();
        if (reduced || !active) return;
        setErasing((count) => count + 1);
      }} />
    </Animated.View>
  );
}
const eraseMs = 160;

// Closes the sheet it is used in (body or footer), with its animation, skipping `holdClose` (e.g. «الخروج دون حفظ» in its footer).
const SheetClose = createContext<() => void>(() => undefined);
export const useSheetClose = () => useContext(SheetClose);

type Frame = (x: number, y: number, width: number, height: number) => void;
/** Where a view sits in the window, on Android, iOS and the web export (a scroll view's own node, or a DOM element). */
export function windowFrame(target: unknown, done: Frame) {
  const t = target as { measureInWindow?: (cb: Frame) => void; getNativeScrollRef?: () => unknown; getScrollableNode?: () => unknown;
    getBoundingClientRect?: () => { left: number; top: number; width: number; height: number } } | null;
  if (typeof t?.measureInWindow === "function") { t.measureInWindow(done); return; }
  const inner = t?.getNativeScrollRef?.() ?? t?.getScrollableNode?.();
  if (inner && inner !== target) { windowFrame(inner, done); return; }
  if (typeof t?.getBoundingClientRect === "function") { const b = t.getBoundingClientRect(); done(b.left, b.top, b.width, b.height); }
}

/** Moves the screen reader (TalkBack, VoiceOver) or, on the web, the browser's focus to the sheet's title. A field that
 *  already holds the focus (typing) keeps it; on opening (`force` false) so does any control inside the sheet that took
 *  the focus first. */
function focusTitle(node: React.ComponentRef<typeof Text> | null, force: boolean) {
  if (!node) return;
  if (Platform.OS === "web") {
    const title = node as unknown as HTMLElement;
    const active = typeof document !== "undefined" ? document.activeElement : null;
    if (active && /^(INPUT|TEXTAREA)$/.test(active.tagName)) return;
    if (!force && active && active !== title && title.closest?.('[aria-modal="true"]')?.contains(active)) return;
    title.focus?.({ preventScroll: true });
    return;
  }
  if (TextInput.State.currentlyFocusedInput()) return;
  void AccessibilityInfo.isScreenReaderEnabled().then((on) => { if (on) AccessibilityInfo.sendAccessibilityEvent(node, "focus"); }).catch(() => {});
}
// Only the web takes a programmatic focus on the title without making it a tab stop. The title is no control, so it
// draws no focus ring (the browser's ring traced its line boxes as a broken outline); the controls after it keep theirs.
const titleFocus = Platform.OS === "web" ? ({ tabIndex: -1 } as object) : null;
const titleRing = Platform.OS === "web" ? ({ outlineStyle: "none" } as unknown as TextStyle) : null;

// The Arabic face has no Latin letters: on the web «NatureCare» in a title would fall back to a thin system font, the
// weakest word of the headline. It is drawn in the brand's Latin face (the header's wordmark) instead.
function brandedTitle(title: string): React.ReactNode {
  if (Platform.OS !== "web" || !title.includes("NatureCare")) return title;
  return title.split(/(NatureCare)/).map((part, index) => part === "NatureCare"
    ? <Text key={index} style={{ fontFamily: font.wordmark }}>{part}</Text> : part);
}

/** A responder event's time (ms), for the finger's speed on release; the clock only has to be the same within a drag. */
const stampOf = (e: GestureResponderEvent) => {
  const t = e.nativeEvent.timestamp;
  return typeof t === "number" && t > 0 ? t : Date.now();
};
/** The web: a text field has the focus (the phones say it through the keyboard's own events). */
const typingOnWeb = () => Platform.OS === "web" && typeof document !== "undefined" && /^(INPUT|TEXTAREA)$/.test(document.activeElement?.tagName ?? "");

export function Sheet({ title, collectionHeader, hero, children, selfScrolling, onClose, busy = false, expanded = false, footer, holdClose, closeRef, holdHeight = false, focusKey, resetStepScroll = false, opensItself = false, titleSelectable = false }: {
  title: string;
  /** The title carries data she may copy (an order number in a detail sheet), so it can be selected and copied. */
  titleSelectable?: boolean;
  /** Catalogue sheets share the same focus, keyboard, Back and drag behaviour.
   * The customer comparison has a solid surround instead of the seller scrim. */
  collectionHeader?: { back?: () => void; customer?: boolean; action?: { icon: LucideIcon; label: string; press: () => void } };
  hero?: { background: string; foreground: string; action?: React.ReactNode; mark?: React.ReactNode; navigation?: React.ReactNode };
  children: React.ReactNode;
  onClose: () => void;
  busy?: boolean;
  expanded?: boolean;
  /** Expanded virtual lists own their scrolling and viewability. */
  selfScrolling?: boolean;
  footer?: React.ReactNode;
  /** Asked before the scrim, the close button or Back closes the sheet; returning true keeps it open (unsaved changes).
   *  `via`: the system's Back («back») or the close button and the scrim («close»), so a step can go back on Back while
   *  «إغلاق» still closes. The sheet's content can still close it with `useSheetClose()`. */
  holdClose?: (via: "back" | "close") => boolean;
  /** Receives the sheet's own animated close (skipping `holdClose`), for a parent that closes it after a save. */
  closeRef?: React.MutableRefObject<(() => void) | null>;
  /** Keeps the height the sheet opened at (a review): taking a row back never shrinks it, so the footer stays put and
   *  only the rows glide. It can still grow (an error above the buttons). */
  holdHeight?: boolean;
  /** A step inside the sheet (its content and footer change in place): when it changes, the focus returns to the title,
   *  which names the step, instead of staying on whatever replaced the pressed button. */
  focusKey?: string | number;
  /** Multi-step forms replace the complete body on each step. */
  resetStepScroll?: boolean;
  /** Web: the sheet opens by itself before any touch (the install invitation). Safari's Back and a script's Back still
   *  close it; Chrome's own Back before a user gesture may skip its entry (web/history.ts). */
  opensItself?: boolean;
}) {
  const styles = useStyles();
  const { width } = useWindowDimensions();
  const palette = useCollectionPalette();
  const textScale = useTextScale();
  const customer = !!collectionHeader?.customer;
  const wide = !!collectionHeader && width >= 650;
  const centered = wide || customer;
  const gutter = wide ? 24 : width <= 370 ? (customer ? 10 : 13) : 18;
  const titleRef = useRef<React.ComponentRef<typeof Text>>(null);
  const scroll = useRef<React.ComponentRef<typeof ScrollView>>(null);
  // The field asking to be in view, and how far the list is scrolled (the reveal moves it by the difference).
  const field = useRef<FieldRef | undefined>(undefined);
  const offset = useRef(0);
  const [keyboardOpen, setKeyboardOpen] = useState(false);
  // While the keyboard opens, is open or has just closed, the frame follows the keyboard at once instead of easing its
  // height over 200ms behind it.
  const [keyboardHold, setKeyboardHold] = useState(false);
  const [held, setHeld] = useState<number | null>(null);
  // Read by the handle's responder, which is made once: no pull while sending, closing or typing.
  const keyboardRef = useRef(false);
  const busyRef = useRef(busy);
  useEffect(() => { keyboardRef.current = keyboardOpen; busyRef.current = busy; }, [keyboardOpen, busy]);
  const holdTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const [isClosing, setIsClosing] = useState(false);
  const [closed, setClosed] = useState(false);
  const progress = useSharedValue(0);
  // The pull on the handle: added to the panel's rise, so the enter and the exit keep their own motion. `leaving` holds
  // the panel's opacity while it leaves by the handle (it slides away whole); `panelHeight` is the panel's measured
  // height, for the release and the scrim.
  const drag = useSharedValue(0);
  const leaving = useSharedValue(0);
  const panelHeight = useSharedValue(0);
  const closing = useRef(false);
  const closeFinished = useRef(false);
  const mounted = useRef(false);
  const onCloseRef = useRef(onClose);
  const closeTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const holdRef = useRef(holdClose);
  useEffect(() => { onCloseRef.current = onClose; holdRef.current = holdClose; }, [onClose, holdClose]);
  useEffect(() => {
    mounted.current = true;
    progress.set(timing(1, 260));
    return () => {
      mounted.current = false;
      clearTimeout(closeTimer.current);
      cancelAnimation(progress);
    };
  }, [progress]);
  // The scrim fades as the panel is pulled down, so it is always as faded as the sheet is dismissed (one source: drag).
  const shade = useAnimatedStyle(() => {
    const h = panelHeight.get();
    const pulled = h > 0 ? Math.min(1, Math.max(0, drag.get()) / h) : 0;
    return { opacity: progress.get() * (1 - pulled) };
  });
  const panel = useAnimatedStyle(() => ({ opacity: leaving.get() ? 1 : progress.get(), transform: [{ translateY: (1 - progress.get()) * 36 + drag.get() }] }));
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  // With reduced motion the field is brought into view at once.
  const reduced = useReducedMotionSetting();
  const still = useRef(reduced);
  useEffect(() => { still.current = reduced; }, [reduced]);
  // The screen reader starts on the title once the sheet has risen (260ms; at once with reduced motion), not on the scrim.
  useEffect(() => {
    const t = setTimeout(() => focusTitle(titleRef.current, false), still.current ? 0 : 280);
    return () => clearTimeout(t);
  }, []);
  // A new step: back to the title once its content is laid out.
  const immersive = !!hero;
  const firstKey = useRef(focusKey);
  useEffect(() => {
    if (focusKey === firstKey.current) return;
    firstKey.current = focusKey;
    if (immersive || resetStepScroll) scroll.current?.scrollTo({ y: 0, animated: false });
    const t = setTimeout(() => focusTitle(titleRef.current, true), 60);
    return () => clearTimeout(t);
  }, [focusKey, immersive, resetStepScroll]);
  const reveal = useCallback((target?: FieldRef) => {
    if (target) field.current = target;
    clearTimeout(timer.current);
    timer.current = setTimeout(() => {
      const list = scroll.current, node = field.current?.current;
      // The web, while a field has the focus: the field (its label and error line when the kit's Field asked) and, when
      // both fit, the action that follows it (a form's «حفظ التغيير» in the body), above the keyboard that now ends the
      // sheet (KeyboardRoom). With nothing being typed (a section the sheet opened on: the orders' dates) it goes on below.
      if (Platform.OS === "web") {
        const element = list as unknown as { getScrollableNode?: () => Element } | null;
        if (revealFocusedField(element?.getScrollableNode?.() ?? (list as unknown as Element | null), { smooth: !still.current, field: node as unknown as Element | null })) return;
      }
      if (list && node) {
        // The whole field, its error line included, inside the visible list with a margin: the list ends where the
        // footer starts, and the footer sits on the keyboard, so the field stays a footer and a margin above it.
        windowFrame(list, (_lx, listTop, _lw, listHeight) => windowFrame(node, (_x, top, _w, height) => {
          const below = top + height + space.md - (listTop + listHeight), above = listTop + space.md - top;
          const by = below > 0 ? below : above > 0 ? -above : 0;
          if (Math.abs(by) > 1) list.scrollTo({ y: Math.max(0, offset.current + by), animated: !still.current });
        }));
        return;
      }
      if (Platform.OS === "web" || !Keyboard.isVisible()) return;
      const input = TextInput.State.currentlyFocusedInput();
      if (input) scroll.current?.scrollResponderScrollNativeHandleToKeyboard(input, 24, !still.current);
    }, 160);
  }, []);
  useEffect(() => {
    const hold = () => { clearTimeout(holdTimer.current); setKeyboardHold(true); };
    const release = () => { clearTimeout(holdTimer.current); holdTimer.current = setTimeout(() => setKeyboardHold(false), 400); };
    const willShow = Keyboard.addListener("keyboardWillShow", hold);
    const willHide = Keyboard.addListener("keyboardWillHide", hold);
    const listener = Keyboard.addListener("keyboardDidShow", () => { hold(); setKeyboardOpen(true); reveal(); });
    const hidden = Keyboard.addListener("keyboardDidHide", () => { hold(); release(); setKeyboardOpen(false); });
    return () => { willShow.remove(); willHide.remove(); listener.remove(); hidden.remove(); clearTimeout(timer.current); clearTimeout(holdTimer.current); };
  }, [reveal]);
  const finishClose = useCallback(() => {
    if (!mounted.current || !closing.current || closeFinished.current) return;
    closeFinished.current = true;
    clearTimeout(closeTimer.current);
    setClosed(true);
    onCloseRef.current();
  }, []);
  // `release`: let go on the handle past the line (where the panel was and the finger's speed, dp and dp per ms). The
  // panel then leaves whole along sheet.ts's exit curve, which starts at her speed, and the scrim fades with it; ✕, the
  // scrim, Back and a parent's close fade it down as before. Returns whether the sheet is closing (holdClose may keep it).
  const close = useCallback((force: boolean, via: "back" | "close" = "close", release?: { offset: number; velocity: number }) => {
    if (busy || closing.current || !mounted.current) return false;
    if (!force && holdRef.current?.(via)) return false;
    closing.current = true;
    setIsClosing(true);
    clearTimeout(timer.current);
    Keyboard.dismiss();
    const height = panelHeight.get();
    if (release && !still.current && height > 0) {
      const { duration, bezier } = sheetLeave({ ...release, height });
      const curve = Easing.bezier(...bezier);
      closeTimer.current = setTimeout(finishClose, duration + 160);
      leaving.set(1);
      cancelAnimation(drag);
      drag.set(withTiming(height, { duration, easing: curve, reduceMotion: ReduceMotion.System }, () => { scheduleOnRN(finishClose); }));
      progress.set(withTiming(0, { duration, easing: curve, reduceMotion: ReduceMotion.System }));
      return true;
    }
    // A cancelled animation still closes. The timer also covers a missing UI-thread callback.
    closeTimer.current = setTimeout(finishClose, 300);
    progress.set(withTiming(0, { duration: 180, easing: EASE_OUT, reduceMotion: ReduceMotion.System }, () => {
      scheduleOnRN(finishClose);
    }));
    return true;
  }, [busy, finishClose, progress, drag, leaving, panelHeight]);
  const requestClose = useCallback(() => { close(false); }, [close]);
  const back = collectionHeader?.back;
  const requestBack = useCallback(() => {
    if (back && !busy && !closing.current) { Keyboard.dismiss(); back(); }
    else close(false, "back");
  }, [back, busy, close]);
  const closeNow = useCallback(() => { close(true); }, [close]);
  // The handle and the title pull the sheet (OC-04, ASM-09): it follows the finger down one to one and gives with the
  // rubber band up (sheetDrag.ts). Let go, it closes when the release would carry it past half the panel (a quick flick
  // from a short pull, a slow pull past the middle), through holdClose and busy like ✕; otherwise it springs home at its
  // own speed, critically damped (0.8 after a flick). The responder claims only a clear vertical move, never the touch
  // start, so ✕, the keyboard button and the title's focus keep their taps; the body's list keeps its own scroll. No
  // pull while sending, closing or typing. Reduced motion: past the line it closes, otherwise it is home at once.
  const closeLatest = useRef(close);
  useEffect(() => { closeLatest.current = close; }, [close]);
  const [trail] = useState(() => fingerTrail());
  const grabbed = useRef(0);
  // While the panel springs home, a touch on the handle stops it where it is (a scroll view in motion): the responder
  // takes the touch start then, not only a move past the slop, or the spring would carry the panel on under a held
  // finger and the grab would start from wherever it had got to. Cleared when the spring ends or the finger takes it.
  const moving = useRef(false);
  const springs = useRef(0);
  const homeDone = useCallback((run: number) => { if (springs.current !== run) return; drag.set(0); moving.current = false; }, [drag]);
  const pull = useMemo(() => {
    const note = (e: GestureResponderEvent) => trail.note(stampOf(e), e.nativeEvent.pageX, e.nativeEvent.pageY);
    const settle = (offset: number, velocity: number) => {
      const run = ++springs.current;
      if (still.current) { cancelAnimation(drag); moving.current = false; drag.set(0); return; }
      moving.current = true;
      // Home, and the sheet's own touches back, even if the spring's end is never told. A grab counts as a new run.
      landFade((ended) => {
        drag.set(withSpring(0, springRelease(pullSpeed(offset, velocity)), (finished) => { if (finished) scheduleOnRN(ended); }));
        return () => cancelAnimation(drag);
      }, () => homeDone(run), HOME_MS + LANDING_GRACE);
    };
    const catchable = () => moving.current && !(busyRef.current || closing.current || keyboardRef.current || typingOnWeb());
    // PanResponder stores these callbacks and invokes them only during a gesture.
    // eslint-disable-next-line react-hooks/refs
    return PanResponder.create({
      onStartShouldSetPanResponderCapture: catchable,
      onStartShouldSetPanResponder: catchable,
      onMoveShouldSetPanResponder: (_, g) => !(busyRef.current || closing.current || keyboardRef.current || typingOnWeb()) && claimsSheetDrag(g.dx, g.dy),
      // Once she holds the sheet, the scroll view or the page does not take the finger away.
      onPanResponderTerminationRequest: () => false,
      // Caught on its way home, it is taken where it is drawn (no jump).
      onPanResponderGrant: (e) => {
        trail.reset();
        note(e);
        springs.current += 1;
        moving.current = false;
        cancelAnimation(drag);
        grabbed.current = grabbedOffset(drag.get());
      },
      onPanResponderMove: (e, g) => {
        note(e);
        drag.set(sheetPull({ grabbed: grabbed.current, dy: g.dy }).translate);
      },
      onPanResponderRelease: (e, g) => {
        // A mouse let go over ✕ or the title does not press it.
        swallowDragClick(e);
        const { offset } = sheetPull({ grabbed: grabbed.current, dy: g.dy });
        const velocity = trail.velocity(stampOf(e)).y;
        if (sheetLetGo({ offset, velocity, height: panelHeight.get() }) === "dismiss" && closeLatest.current(false, "close", { offset, velocity })) return;
        settle(offset, velocity);
      },
      // Another view took the touch: the panel comes home from rest.
      onPanResponderTerminate: () => settle(0, 0),
    });
  }, [drag, panelHeight, trail, homeDone]);
  // The browser's Back, the Android back gesture and the iOS edge swipe reach the sheet before the screen under it, and
  // go through the same path as Android's Back (holdClose asks about unsaved changes; busy keeps it open). Answered until
  // the sheet is gone, so a second Back during its exit never reaches the screen under it either; once the exit has
  // finished (before React has unregistered it) Back passes on.
  useWebBack(!closed, () => (closeFinished.current ? false : requestBack()), { beforeGesture: opensItself });
  useEffect(() => {
    if (!closeRef) return;
    closeRef.current = closeNow;
    return () => { closeRef.current = null; };
  }, [closeRef, closeNow]);
  // The dialog already owns focus and its own native window. A virtual
  // cursor on the web must not traverse the seller UI behind the opaque view.
  React.useLayoutEffect(() => {
    if (Platform.OS !== "web" || !customer || closed || typeof document === "undefined") return;
    const root = document.getElementById("root");
    if (!root || root.contains(titleRef.current as unknown as Node)) return;
    const previous = root.inert;
    root.inert = true;
    return () => { root.inert = previous; };
  }, [customer, closed]);
  if (closed) return null;
  const action = collectionHeader?.action;
  const toolButton = (Icon: LucideIcon, label: string, mode: "back" | "action" | "close" = "close") => (
    <ActionPressable onPress={mode === "back" ? requestBack : mode === "action" ? action?.press : requestClose} accessibilityLabel={label} accessibilityRole="button"
      disabled={busy || isClosing} style={({ pressed }) => [styles.toolButton, pressed && styles.dimmed]}>
      <View style={[styles.toolDisc, { backgroundColor: palette.brandSoft }]}>
        <Icon size={17} color={palette.ink} aria-hidden />
      </View>
    </ActionPressable>
  );
  const frame = keyboardOpen || keyboardHold ? undefined : frameTransition;
  return (
    // The dialog is named by its title (the web's role="dialog"; on the phones the title takes the focus).
    <Modal animationType="none" transparent onRequestClose={requestBack} pointerEvents={isClosing ? "none" : "auto"} aria-hidden={isClosing} aria-label={title}>
      {/* On the web the room under the footer is the part of the page the on-screen keyboard covers (iPhone); Android's
          layout shrinks with the keyboard itself (interactive-widget=resizes-content), so the sheet already ends above it. */}
      <KeyboardRoom style={[styles.overlay, centered && styles.centered, customer && { paddingHorizontal: 12, backgroundColor: palette.heroFrom }]} behavior={Platform.OS === "ios" ? "padding" : "height"} accessibilityViewIsModal
        pointerEvents={isClosing ? "none" : "auto"} aria-hidden={isClosing} accessibilityElementsHidden={isClosing}
        importantForAccessibility={isClosing ? "no-hide-descendants" : "auto"} onAccessibilityEscape={requestClose}>
        {/* The scrim closes on a tap but is not a control for the screen reader or the keyboard (it would be the first stop
            and one double tap would close the sheet): ✕, Back, Escape and VoiceOver's escape gesture close it there. A plain
            touch responder, not a Pressable, so the web's focus trap never lands on it. */}
        {customer ? <LinearGradient style={StyleSheet.absoluteFill} pointerEvents="none"
          start={{x:0,y:0}} end={{x:1,y:1}} colors={[palette.gold+"33", "transparent", palette.heroMuted+"24"]} /> :
        <Animated.View pointerEvents={isClosing ? "none" : "auto"} style={[StyleSheet.absoluteFill, shade]} accessible={false}
          importantForAccessibility="no-hide-descendants" accessibilityElementsHidden aria-hidden>
          <View style={styles.scrim} onStartShouldSetResponder={() => !busy && !isClosing} onResponderRelease={(e) => { endTouchHere(e); requestClose(); }} testID="sheet-scrim" />
        </Animated.View>}
        {/* The frame carries any change of height (a review row undone, the footer swapping to the leave question) over
            200ms, so the sheet's top edge glides instead of jumping. The panel's background runs on below its foot, so the
            bottom never opens while the frame shrinks. */}
        <Animated.View layout={frame}
          onLayout={(event) => { if (holdHeight && held == null) setHeld(event.nativeEvent.layout.height); }}
          style={[styles.frame, collectionHeader && { maxWidth: customer ? 500 : 520, maxHeight: wide ? "91%" : "94%" }, expanded && { height: "92%", maxHeight: "94%" }, held != null && { minHeight: held }]}>
        <Animated.View pointerEvents={isClosing ? "none" : "auto"} onLayout={(event) => panelHeight.set(event.nativeEvent.layout.height)}
          style={[styles.sheet, centered && styles.roundSheet, hero && { backgroundColor: hero.background }, expanded ? styles.flex : held != null && styles.grow, panel]}>
        {!centered && <View pointerEvents="none" style={[styles.tail, hero && { backgroundColor: hero.background }]} />}
        {/* Expanded, the sheet has a fixed height: the body fills it, so the footer stays at the foot whatever the content. */}
        <SafeAreaView edges={["bottom"]} style={[styles.sheetBody, expanded ? styles.flex : held != null && styles.grow]}>
          {/* The handle and the header are where she pulls the sheet (dragSurface: on the web the finger belongs to them,
              the page neither scrolls nor selects under it). */}
          <View {...pull.panHandlers} style={dragSurface} testID="sheet-grab">
            {!centered && <View accessible={false} importantForAccessibility="no-hide-descendants" style={[styles.handle, collectionHeader && styles.toolHandle, hero && {backgroundColor: hero.foreground, opacity: 0.4}]} />}
            <View style={[styles.sheetHeader, hero?.navigation!=null&&{paddingVertical:4,gap:6},
              collectionHeader && [styles.toolHeader, { borderColor: palette.line, minHeight: customer ? 56 : wide ? 62 : 54 }]]}>
              {collectionHeader && (back ? toolButton(ChevronRight, "رجوع", "back")
                : action ? toolButton(action.icon, action.label, "action") : <View style={styles.toolButton} />)}
              {hero?.mark}
              <Txt ref={titleRef} kind="title" accessibilityRole="header" selectable={titleSelectable} style={[styles.flex, titleRing, hero && {color:hero.foreground},
                collectionHeader && { textAlign: "center", fontSize: 16.64 * textScale, lineHeight: 25 * textScale, color: palette.ink }]} {...titleFocus} testID="sheet-title">{brandedTitle(title)}</Txt>
              {keyboardOpen && <IconButton icon={ChevronDown} label="إخفاء لوحة المفاتيح" onPress={() => Keyboard.dismiss()} />}
              {hero?.action}
              {collectionHeader ? toolButton(X, "إغلاق") : <IconButton dark={!!hero} icon={X} label="إغلاق" disabled={busy || isClosing} onPress={requestClose} />}
            </View>
          </View>
          {hero?.navigation}
          <KeyboardFocus.Provider value={reveal}>
            {/* The list and the footer carry their own moves over the same 200ms as the frame, so when the sheet changes
                height only its top edge glides: the footer never lurches and the list's foot never clips. */}
            {selfScrolling && expanded ? <SheetClose.Provider value={closeNow}>{children}</SheetClose.Provider> : <Animated.ScrollView ref={scroll} layout={frame} keyboardShouldPersistTaps="handled" keyboardDismissMode="none"
              scrollEventThrottle={32} onScroll={(e) => { offset.current = e.nativeEvent.contentOffset.y; }}
              contentContainerStyle={[styles.sheetContent, collectionHeader && { paddingHorizontal: gutter, paddingTop: wide ? 18 : 14, paddingBottom: wide ? 24 : 22 }]} style={expanded ? styles.flex : held != null ? styles.grow : styles.shrink}>
              {/* The body can close its sheet too (a choice that completes the sheet, e.g. picking an alternative). */}
              <SheetClose.Provider value={closeNow}>{children}</SheetClose.Provider>
            </Animated.ScrollView>}
          </KeyboardFocus.Provider>
          {footer && <Animated.View layout={frame} style={[styles.sheetFooter, collectionHeader && { paddingHorizontal: gutter }, hero && { borderTopColor: "transparent" }]} testID="sheet-footer"><SheetClose.Provider value={closeNow}>{footer}</SheetClose.Provider></Animated.View>}
        </SafeAreaView>
        </Animated.View>
        </Animated.View>
      </KeyboardRoom>
      {/* The toasts draw above the sheet (a Modal is its own window, so the app's own stack would sit behind it). A
          sibling of the keyboard room, so it stays below the status bar while the sheet rises with the keyboard. */}
      {!customer && <ToastLayer />}
    </Modal>
  );
}

const useStyles = themedStyles((color) => StyleSheet.create({
  flex: { flex: 1 },
  shrink: { flexShrink: 1 },
  // A held review fills its held height but still sizes from its content (basis auto, as in the captain's sheet). With
  // flex: 1 (basis 0 in Yoga) the content stopped counting once held, so anything that arrived after the first layout
  // (the navigation bar's inset on Android, an error above the buttons) took its room from the list and hid the last
  // change under «اعتماد» (owner's screenshots, 2 December 2026).
  grow: { flexGrow: 1, flexShrink: 1 },
  icon: { width: touch, height: touch, borderRadius: radius.pill, alignItems: "center", justifyContent: "center" },
  iconSlim: { width: touch - 8, height: touch - 8 },
  iconLight: { backgroundColor: color.surface },
  iconSelected: { backgroundColor: color.brandSoft },
  iconDark: { backgroundColor: "rgba(255,255,255,0.14)" },
  dimmed: { opacity: 0.55 },
  centered: { justifyContent: "center" },
  roundSheet: { borderRadius: 24, borderTopLeftRadius: 24, borderTopRightRadius: 24, overflow: "hidden" },
  toolHeader: { padding: 0, paddingHorizontal: 6, paddingBottom: 0, gap: 2, borderBottomWidth: 1 },
  toolHandle: { width: 40, marginTop: 6 },
  toolButton: { width: touch, height: touch, alignItems: "center", justifyContent: "center" },
  toolDisc: { width: 35, height: 35, alignItems: "center", justifyContent: "center", borderRadius: 18 },
  overlay: { flex: 1, justifyContent: "flex-end", alignItems: "center" },
  scrim: { flex: 1, backgroundColor: color.scrim },
  sheetBody: { flexShrink: 1 },
  handle: { width: 34, height: 4, marginTop: space.sm, borderRadius: radius.pill, alignSelf: "center", backgroundColor: color.lineStrong },
  sheetFooter: { paddingHorizontal: space.lg, paddingTop: space.sm, paddingBottom: space.sm, gap: space.sm, borderTopWidth: 1, borderColor: color.line },
  frame: { width: "100%", maxWidth: 580, maxHeight: "90%" },
  sheet: { flexShrink: 1, backgroundColor: color.surface, borderTopLeftRadius: radius.xl, borderTopRightRadius: radius.xl, borderCurve: "continuous" },
  tail: { position: "absolute", left: 0, right: 0, top: "100%", height: 480, backgroundColor: color.surface },
  sheetHeader: { ...rtlRow, padding: space.lg, paddingBottom: space.sm, gap: space.md },
  sheetContent: { paddingHorizontal: space.lg, paddingBottom: space.lg, gap: space.md },
}));
