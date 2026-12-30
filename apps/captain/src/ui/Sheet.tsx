// The window that rises from the foot of the screen (the approved design): one white sheet, edge to edge, that follows the finger when its head
// is pulled down. The page it covers steps back a little behind it. `edge="details"` is not a window but a page of its own, in from the side.
import React, { useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { Animated, Easing, Keyboard, KeyboardAvoidingView, PanResponder, Platform, Pressable, StyleSheet, View, useWindowDimensions } from "react-native";
import Reanimated, { LinearTransition } from "react-native-reanimated";
import { LinearGradient } from "expo-linear-gradient";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { PageFrameProvider, RoundButton, SHEET, alpha, landRun, marksOnPaper, springOf, useFoot, usePageFrame, usePhoneBars } from "@naturecare/ui";
import { claimsSheetDrag, fingerTrail, grabbedOffset, pullSpeed, sheetLeave, sheetLetGo, sheetPull } from "@naturecare/ui/src/sheetDrag";
import { settled } from "@naturecare/ui/src/leaf/spring";
import { useAnimatedValue } from "./animation";
import { BarOver, useAppWidth, usePageOver } from "./beside";
import { EASE_IN_OUT } from "./easing";
import { Text, sheetShadow, useMotion, useTheme } from "./base";

export interface Anchor { x: number; y: number; width: number; height: number }
const sheetFrame = LinearTransition.duration(200).easing(EASE_IN_OUT);
const native = Platform.OS !== "web";
/** Pages that answer to the list beside them, now on the screen. */ let beside = 0;
/** In: the design's spring of 380 ms, drawn to its rest. Out: the one of 300. */
const RISE = 420, LEAVE = 270, PAGE = 360, MELT = 150;

/** How far the page behind has stepped back (0 not at all, 1 whole). The shell draws it; the first window in sends it, the last one out brings it back. */
export const steppedBack = new Animated.Value(0);
let windows = 0;
const watchers = new Set<() => void>();
const say = () => watchers.forEach((watcher) => watcher());
const watch = (watcher: () => void) => { watchers.add(watcher); return () => { watchers.delete(watcher); }; };
/** Whether a window stands over the page: the page has round corners while it stands behind one. */
export const useWindowOver = () => useSyncExternalStore(watch, () => windows > 0, () => false);
function stepBack(motion: boolean) {
  const go = (to: number, ms: number) => {
    if (!motion) { steppedBack.stopAnimation(); steppedBack.setValue(0); return; }
    Animated.timing(steppedBack, { toValue: to, duration: ms, easing: settled, useNativeDriver: native, isInteraction: false }).start();
  };
  if (windows++ === 0) { go(1, RISE); say(); }
  let left = false;
  return () => { if (left) return; left = true; if (--windows === 0) { go(0, LEAVE); say(); } };
}

export function Sheet({ title, detail, ownFrame = false, children, onClose, closeDisabled = false, footer, closeRef, holdClose, testID, holdHeight = false, steady = false, edge = false, listAnswers = false, closeLabel = "إغلاق", headerTools, scrollRef }: {
  title: string;
  /** One small line under the title. */
  detail?: string;
  children: React.ReactNode;
  onClose: () => void;
  closeDisabled?: boolean;
  /** What the close button is called where «إغلاق» would mean something else. */
  closeLabel?: string;
  /** Where it was asked from. Every window now rises from the foot of the screen, within reach of the thumb. */
  anchor?: Anchor;
  /** Receives the sheet's animated close (skipping `holdClose`), for a parent that closes it after a save. */
  closeRef?: React.MutableRefObject<(() => void) | null>;
  /** Asked before the scrim, the close button, a pull or escape closes the sheet; true keeps it open (changes not applied). */
  holdClose?: () => boolean;
  testID?: string;
  /** Keeps the height the sheet had when this turned on (a review): taking a row back never shrinks it, so the footer
   *  stays put and only the rows glide. It can still grow. */
  holdHeight?: boolean;
  /** No layout glide: the frame and its parts take a new size at once. For a sheet that holds its height and fades the
   *  content that changes (the web draws a gliding frame by scaling its content, which distorts it for a few frames). */
  steady?: boolean;
  /** A full scrolling task supplies its own header, scroller and action bar. "page": it is a page of the kit, which keeps off the phone's edges by itself. */
  ownFrame?: boolean | "page";
  /** "details": a page of its own, in from the side. "leaf": the same, and it draws its own head and ground with the kit's LeafPage or PaperPage. */
  edge?: boolean | "details" | "leaf";
  /** A page that lies beside the list on an open phone: the list goes on answering there, and what he touches in it takes this page's place.
   *  Without it a touch outside the page leaves the page, as it does with a window. */ listAnswers?: boolean;
  outlineClose?: boolean;
  headerTools?: React.ReactNode;
  /** The scrolling body, for a sheet that brings a section into view. */
  scrollRef?: React.Ref<any>;
  /** Actions that stay in view under the scrolling content, so a long sheet never hides its main button. */
  footer?: React.ReactNode;
}) {
  const { s, colors, side } = useTheme();
  const moves = useMotion(), page = edge === "details" || edge === "leaf";
  usePhoneBars(undefined, page ? undefined : marksOnPaper(colors.dark));
  const closing = useRef(false), panel = useRef<React.ElementRef<typeof View>>(null);
  const outer = usePageFrame(), { height } = useWindowDimensions(), insets = useSafeAreaInsets(), all = useAppWidth(), over = usePageOver(), list = page ? over.list : 0, width = all - list;
  /** 1 open, 0 away. Where another page of the list's stood a moment ago, this one takes its place at once. */
  const [motion] = useState(() => moves && !(listAnswers && list > 0 && beside > 0)), a = useAnimatedValue(motion ? 0 : 1);
  const [tall, setTall] = useState(height);
  const [availableHeight, setAvailableHeight] = useState(height);
  // While the keyboard opens, is open or has just closed, the frame follows it at once (no 200ms ease behind it).
  const keyboardHold = useKeyboardHold();
  const [held, setHeld] = useState<number | null>(null);
  // The height is kept only while asked (the review step); leaving it lets the sheet size to its content again.
  if (!holdHeight && held != null) setHeld(null);
  const [visibleHeight, setVisibleHeight] = useState<number | null>(null);
  useEffect(()=>{
    if(Platform.OS!=="web"||typeof window==="undefined")return;
    const viewport=window.visualViewport;
    if(!viewport)return;
    // Keep an active input inside the scrollable body. The sheet header and submit bar stay in place.
    let pending = 0, afterLayout=0;
    const reveal = () => {
      const field=document.activeElement;
      if(!(field instanceof HTMLTextAreaElement || field instanceof HTMLInputElement))return;
      for(let body=field.parentElement;body;body=body.parentElement){
        if(!/scroll|auto/.test(window.getComputedStyle(body).overflowY)||body.clientHeight>=body.scrollHeight)continue;
        const frame=body.getBoundingClientRect(),box=field.getBoundingClientRect();
        if(box.bottom>frame.bottom-12 || box.top<frame.top+12){
          body.scrollTop+=box.top-frame.top-Math.max(8,(frame.height-box.height)/2);
        }
        break;
      }
    };
    const follow=()=>{
      window.clearTimeout(pending);
      window.clearTimeout(afterLayout);
      pending=window.setTimeout(reveal,90);
      // Re-check the active control after the animated layout settles.
      afterLayout=window.setTimeout(reveal,345);
    };
    const resize=()=>{setVisibleHeight(viewport.scale===1?Math.round(viewport.height+viewport.offsetTop):null);follow()};
    resize();
    document.addEventListener("focusin",follow);
    window.addEventListener("resize",follow);
    viewport.addEventListener("resize",resize);
    viewport.addEventListener("scroll",resize);
    return ()=>{
      document.removeEventListener("focusin",follow);
      window.removeEventListener("resize",follow);
      window.clearTimeout(pending);
      window.clearTimeout(afterLayout);
      viewport.removeEventListener("resize",resize);
      viewport.removeEventListener("scroll",resize);
    };
  },[]);
  const keyboardInset=visibleHeight===null?0:Math.max(0,height-visibleHeight);
  const frame = motion && !keyboardHold && !steady && !keyboardInset ? sheetFrame : undefined;
  const floats = !page && width >= 600, footTold = useFoot(floats ? 20 : 0);
  const panelWidth = Math.min(width, page ? width : 560);
  // What stands in a window that floats measures itself by the window, not by the page behind it.
  const inWindow = useMemo(() => ({ ...outer, rail: 0, width: panelWidth, across: undefined }), [outer, panelWidth]);
  const room = Math.min(availableHeight, height - keyboardInset);
  const panelHeight = Math.max(120, page ? room : room - insets.top - 28 - (floats ? 20 : 0));
  // A sheet taken away while it closes says nothing more: its parent may already show another.
  const leaving = useRef<(() => void) | null>(null), behind = useRef<(() => void) | null>(null);
  useLayoutEffect(() => () => { leaving.current?.(); behind.current?.(); }, []);
  useEffect(() => { if (!listAnswers) return; beside++; return () => { beside--; }; }, [listAnswers]);
  const first = useRef({ motion, page, ms: !page ? RISE : list ? MELT : PAGE });
  useLayoutEffect(() => {
    const { motion: moves, page: whole, ms } = first.current;
    if (!whole) behind.current = stepBack(moves);
    if (!moves) return () => a.stopAnimation();
    // It comes up by exactly its own height, so a short window and a tall one arrive alike.
    const box = panel.current?.getBoundingClientRect?.();
    if (box?.height) setTall(box.height + (whole ? 0 : 24));
    // The sheet ends whole even if its animation never reports, unless it is already closing.
    return landRun(Animated.timing(a, { toValue: 1, duration: ms, easing: settled, useNativeDriver: native, isInteraction: false }), () => { if (!closing.current) a.setValue(1); }, ms);
  }, [a]);
  const leave = (ms: number, easing: (t: number) => number) => {
    if (closeDisabled || closing.current) return;
    closing.current = true;
    behind.current?.();
    if (!motion || (listAnswers && list > 0)) { onClose(); return; }
    leaving.current = landRun(Animated.timing(a, { toValue: 0, duration: ms, easing, useNativeDriver: native, isInteraction: false }), onClose, ms);
  };
  const closeNow = () => {
    const box = panel.current?.getBoundingClientRect?.();
    if (box?.height && !page) setTall(box.height + 24);
    leave(page && list ? MELT : LEAVE, settled);
  };
  const close = () => {
    if (holdClose?.()) return;
    closeNow();
  };
  const latestClose = useRef(closeNow), latestAsk = useRef(close);
  useEffect(() => { latestClose.current = closeNow; latestAsk.current = close; });
  useEffect(() => {
    if (!closeRef) return;
    closeRef.current = () => latestClose.current();
    return () => { closeRef.current = null; };
  }, [closeRef]);
  // The head follows the finger: down one to one, up against a soft limit, and a throw carries it away.
  const pull = useRef({ grabbed: 0, height: 0, offset: 0 }), trail = useRef(fingerTrail()).current;
  const live = useRef({ tall, letGo: (_: number) => {}, locked: false });
  useEffect(() => {
    live.current = { tall, locked: closeDisabled || !motion || page, letGo: (velocity: number) => {
      const { offset, height: whole } = pull.current;
      if (sheetLetGo({ offset, velocity, height: whole }) === "dismiss" && !holdClose?.()) {
        const { duration, bezier } = sheetLeave({ offset: Math.max(0, offset), velocity, height: whole });
        leave(duration, Easing.bezier(...bezier));
        return;
      }
      Animated.spring(a, { toValue: 1, velocity: (-pullSpeed(offset, velocity) * 1000) / whole, ...springOf("release"), useNativeDriver: native, isInteraction: false }).start();
    } };
  });
  // eslint-disable-next-line react-hooks/refs -- its handlers run under a finger, never while the window is drawn
  const [grab] = useState(() => PanResponder.create({
    onMoveShouldSetPanResponder: (_, g) => !live.current.locked && !closing.current && claimsSheetDrag(g.dx, g.dy),
    onPanResponderGrant: (event) => {
      trail.reset();
      trail.note(event.nativeEvent.timestamp, 0, event.nativeEvent.pageY);
      a.stopAnimation((now) => { pull.current = { grabbed: grabbedOffset((1 - now) * live.current.tall), height: live.current.tall, offset: 0 }; });
    },
    onPanResponderMove: (event, g) => {
      trail.note(event.nativeEvent.timestamp, 0, event.nativeEvent.pageY);
      const { grabbed, height: whole } = pull.current;
      if (!whole) return;
      const at = sheetPull({ grabbed, dy: g.dy });
      pull.current.offset = at.offset;
      a.setValue(1 - at.translate / whole);
    },
    onPanResponderRelease: (event) => live.current.letGo(trail.velocity(event.nativeEvent.timestamp).y),
    onPanResponderTerminate: () => live.current.letGo(0),
    onPanResponderTerminationRequest: () => false,
  }));
  const foot = 14 + insets.bottom;
  const head = page ? (
    <View style={[s.row, { gap: 12, minHeight: 60, paddingTop: insets.top + 6, paddingBottom: 6, paddingHorizontal: side }]}>
      <RoundButton icon="back" label={closeLabel} onPress={close} disabled={closeDisabled} style={{ marginHorizontal: -2 }} />
      <Text accessibilityRole="header" numberOfLines={2} style={[s.pageTitle, { flex: 1 }]}>{title}</Text>
      {headerTools}
    </View>
  ) : (
    <View {...grab.panHandlers} style={[s.sheetHeading, Platform.OS === "web" && ({ touchAction: "none", cursor: "grab" } as object)]}>
      <View style={{ position: "absolute", top: 9, left: "50%", marginLeft: -19, width: 38, height: 5, borderRadius: 3, backgroundColor: colors.rule }} />
      <View style={{ flex: 1, minWidth: 0 }}>
        <Text accessibilityRole="header" selectable={false} style={{ fontWeight: "700", fontSize: 21, lineHeight: 30 }}>{title}</Text>
        {!!detail && <Text selectable={false} style={{ fontSize: 14, color: colors.muted }}>{detail}</Text>}
      </View>
      {headerTools}
      <RoundButton icon="x" label={closeLabel} onPress={close} disabled={closeDisabled} style={{ marginHorizontal: -2 }} />
    </View>
  );
  // A page that draws itself asks the frame for its way back and the phone's edges, as every page of the shell does.
  const pageFrame = useMemo(() => ({ top: insets.top, bottom: insets.bottom, root: false, bar: false, ...over.frame, back: () => latestAsk.current(), backLabel: closeLabel === "إغلاق" ? "رجوع" : closeLabel }), [insets.top, insets.bottom, over, closeLabel]);
  const body = edge === "leaf" ? <View style={{ height: panelHeight }}><PageFrameProvider value={pageFrame}>{children}</PageFrameProvider></View> : ownFrame ? <View style={{ height: panelHeight, paddingTop: page && ownFrame !== "page" ? insets.top : 0, paddingBottom: ownFrame === "page" ? 0 : insets.bottom }}>{children}</View> : (
    <>
      {head}
      {/* The list and the footer carry their own moves over the same 200ms as the frame, so when the sheet changes
          height only its top edge glides: the footer never lurches and the list's foot never clips. */}
      <Reanimated.ScrollView
        ref={scrollRef}
        layout={frame}
        style={{ flexGrow: page || held != null ? 1 : 0, flexShrink: 1 }}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode={Platform.OS === "web" ? "none" : "on-drag"}
        contentContainerStyle={{ paddingHorizontal: side, paddingTop: 6, paddingBottom: footer ? 22 : 22 + insets.bottom, gap: 12, ...(page ? { width: "100%", maxWidth: 760, alignSelf: "center" } : null) }}
      >
        {children}
      </Reanimated.ScrollView>
      {footer && (
        <Reanimated.View layout={frame} onLayout={footTold} style={[s.sheetFooter, { paddingBottom: foot }]}>
          <LinearGradient pointerEvents="none" colors={[alpha(colors.bg, 0), colors.bg]} style={{ position: "absolute", left: 0, right: 0, top: -25, height: 26 }} />
          {footer}
        </Reanimated.View>
      )}
    </>
  );
  const seen = a.interpolate({ inputRange: [0, 1], outputRange: [0, 1], extrapolate: "clamp" });
  return (
    <View style={StyleSheet.absoluteFill} pointerEvents="box-none" accessibilityViewIsModal={!(listAnswers && list > 0)} onAccessibilityEscape={close}>
      {!(listAnswers && list > 0) && (
        <Animated.View style={[StyleSheet.absoluteFill, { opacity: motion ? seen : 1 }]}>
          <Pressable onPress={close} disabled={closeDisabled} accessibilityLabel="إغلاق النافذة" style={[StyleSheet.absoluteFill, { backgroundColor: list ? undefined : colors.scrim }]} />
        </Animated.View>
      )}
      <KeyboardAvoidingView
        behavior={Platform.OS === "ios" ? "padding" : "height"}
        onLayout={(event) => setAvailableHeight(event.nativeEvent.layout.height)}
        style={[StyleSheet.absoluteFill, { bottom: keyboardInset, left: insets.left, right: insets.right + list, justifyContent: "flex-end", alignItems: "center", paddingBottom: floats ? 20 : 0 }]}
        pointerEvents="box-none"
      >
        {/* A bottom sheet changes height (a review row undone, the footer swapping to a question): its frame carries the change over
            200ms (ease in-out), so the top edge glides instead of jumping. The entrance plays on a wrapper that fills the space and
            never resizes; the panel's colour runs on below its content, so no gap opens while the frame shrinks or is pulled up. */}
        <Animated.View
          pointerEvents="box-none"
          style={{ flex: 1, width: panelWidth, justifyContent: "flex-end", opacity: page && motion ? a.interpolate({ inputRange: [0, 0.35, 1], outputRange: [0, 1, 1], extrapolate: "clamp" }) : 1,
            transform: [page ? { translateX: motion && !list ? a.interpolate({ inputRange: [0, 1], outputRange: [-Math.min(width, 460), 0] }) : 0 } : { translateY: motion ? a.interpolate({ inputRange: [0, 1], outputRange: [tall, 0] }) : 0 }] }}
        >
          {!floats && !page && <View pointerEvents="none" style={{ position: "absolute", left: 0, right: 0, bottom: -120, height: 121, backgroundColor: colors.bg }} />}
          <Reanimated.View
            ref={panel as never}
            testID={testID ?? "sheet-panel"}
            layout={frame}
            onLayout={(event) => { if (holdHeight && held == null) setHeld(event.nativeEvent.layout.height); }}
            style={[s.sheet, page ? { borderTopLeftRadius: 0, borderTopRightRadius: 0, minHeight: panelHeight } : { boxShadow: sheetShadow(colors) }, floats && { borderRadius: SHEET }, { flexShrink: 1, maxHeight: panelHeight }, held != null && !keyboardHold && { minHeight: Math.min(held, panelHeight) }]}
          >
            <View style={{ flexShrink: 1, flexGrow: page || held != null ? 1 : 0, backgroundColor: colors.bg }}>
              {/* On web a non-animated sheet must not create an invisible scroll range behind its keyboard focus. */}
              {native && <View pointerEvents="none" style={{ position: "absolute", left: 0, right: 0, top: "100%", height: 480, backgroundColor: colors.bg }} />}
              <PageFrameProvider value={floats ? inWindow : outer}>{body}</PageFrameProvider>
            </View>
          </Reanimated.View>
        </Animated.View>
      </KeyboardAvoidingView>
      {page && !(listAnswers && list > 0) && <BarOver keep={listAnswers} leave={() => { if (closeDisabled || closing.current || holdClose?.()) return false; closeNow(); return true; }} />}
    </View>
  );
}

/** True while the keyboard opens, is open, or closed less than 400ms ago: layout eases are skipped so frames follow the
 *  keyboard at once instead of gliding 200ms behind it. On iOS the review's held height is also released while typing,
 *  because the padding-behaviour keyboard view does not shrink the sheet's available height. */
export function useKeyboardHold() {
  const [hold, setHold] = useState(false);
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const on = () => { clearTimeout(timer); setHold(true); };
    const release = () => { on(); timer = setTimeout(() => setHold(false), 400); };
    const subs = [Keyboard.addListener("keyboardWillShow", on), Keyboard.addListener("keyboardDidShow", on),
      Keyboard.addListener("keyboardWillHide", on), Keyboard.addListener("keyboardDidHide", release)];
    return () => { clearTimeout(timer); subs.forEach((sub) => sub.remove()); };
  }, []);
  return hold;
}
