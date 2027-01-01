// What opens over a page of the house. `InnerPage`: a page of its own, in from the side like the pages of the shell, for something he looks at
// and leaves again (a product, a count, a transfer); what is inside draws its own head (PaperPage, LeafPage). `Win`: a window from the foot.
// Both stand in a Modal, so they lie over the bottom bar, and a passing word shows over them.
import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import { Animated, KeyboardAvoidingView, Modal, Platform, Pressable, StyleSheet, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { FeetProvider, PageFrameProvider, RAIL_ROOM, ToastLayer, landRun, makeFeet, marksOnPaper, usePhoneBars, type Frame } from "@naturecare/ui";
import { settled } from "@naturecare/ui/src/leaf/spring";
import { useAnimatedValue } from "./animation";
import { BarOver, StripOver, useAppWidth, usePageOver } from "./beside";
import { useMotion, useTheme } from "./base";
import { Sheet } from "./Sheet";

const native = Platform.OS !== "web", PAGE = 360, LEAVE = 240, MELT = 150;
type Inner = { shine: (light: boolean) => void; hold: (ask: (() => boolean | void) | null) => () => void; leave: () => void };
const InnerContext = createContext<Inner | null>(null);
/** What stands inside an inner page that changes what it holds (a step, a new operation that becomes its own page) says for itself whether its
 *  head is on the leaf, and what the way back means there. It gets the page's way out. */
export function useInner({ light, onBack }: { light: boolean; onBack?: () => boolean | void }) {
  const inner = useContext(InnerContext), shine = inner?.shine, hold = inner?.hold;
  useEffect(() => { shine?.(light); }, [shine, light]);
  useEffect(() => hold?.(onBack ?? null));
  return inner?.leave;
}

export function InnerPage({ children, onClose, onBack, closeRef, label = "إغلاق", light: given, testID = "sheet-panel" }: {
  children: React.ReactNode;
  /** It has left the screen. */ onClose: () => void;
  /** Asked by the way back before it leaves: true keeps him here (a step back inside, a question). */ onBack?: () => boolean | void;
  /** Receives the page's own way out, for what closes it by itself. */ closeRef?: React.RefObject<(() => void) | null>;
  label?: string;
  /** Its head stands on the leaf: the phone's clock is white. */ light?: boolean; testID?: string;
}) {
  const { colors } = useTheme(), motion = useMotion(), width = useAppWidth(), insets = useSafeAreaInsets(), over = usePageOver(), { list } = over, rail = list ? RAIL_ROOM : over.frame.rail, pace = useRef(list ? { in: MELT, out: MELT } : { in: PAGE, out: LEAVE });
  const a = useAnimatedValue(motion ? 0 : 1), moves = useRef(motion), [own, shine] = useState<boolean>(), inside = useRef<(() => boolean | void) | null>(null), light = own ?? given, leaving = useRef<(() => void) | null>(null), closing = useRef(false), done = useRef(onClose), asks = useRef(onBack);
  usePhoneBars(light ? "light" : marksOnPaper(colors.dark), marksOnPaper(colors.dark));
  useEffect(() => { done.current = onClose; asks.current = onBack; });
  useEffect(() => {
    if (!moves.current) return () => leaving.current?.();
    const stop = landRun(Animated.timing(a, { toValue: 1, duration: pace.current.in, easing: settled, useNativeDriver: native, isInteraction: false }), () => { if (!closing.current) a.setValue(1); }, pace.current.in);
    return () => { stop?.(); leaving.current?.(); };
  }, [a]);
  const leave = useCallback(() => {
    if (closing.current) return;
    closing.current = true;
    if (!moves.current) { done.current(); return; }
    leaving.current = landRun(Animated.timing(a, { toValue: 0, duration: pace.current.out, easing: settled, useNativeDriver: native, isInteraction: false }), () => done.current(), pace.current.out);
  }, [a]);
  const back = useCallback(() => { if (!inside.current?.() && !asks.current?.()) leave(); }, [leave]), [feet] = useState(makeFeet);
  useEffect(() => {
    if (!closeRef) return;
    closeRef.current = leave;
    return () => { closeRef.current = null; };
  }, [closeRef, leave]);
  const frame = useMemo<Frame>(() => ({ top: insets.top, bottom: insets.bottom, root: false, bar: false, ...over.frame, back, backLabel: label }), [insets.top, insets.bottom, over, back, label]);
  const inner = useMemo<Inner>(() => ({ shine, hold: (ask) => { inside.current = ask; return () => { if (inside.current === ask) inside.current = null; }; }, leave }), [leave]);
  return (
    <Modal visible transparent onRequestClose={back}>
      <View style={StyleSheet.absoluteFill} accessibilityViewIsModal onAccessibilityEscape={back}>
        {list ? <Pressable onPress={back} accessibilityLabel={label} style={StyleSheet.absoluteFill} /> : <Animated.View style={[StyleSheet.absoluteFill, { backgroundColor: colors.scrim, opacity: a }]} />}
        <Animated.View testID={testID} style={[StyleSheet.absoluteFill, { overflow: "hidden", right: list ? list + insets.right : 0, paddingLeft: insets.left, paddingRight: list ? 0 : insets.right, backgroundColor: light ? colors.leaf : colors.bg }, list ? { opacity: a } : { opacity: a.interpolate({ inputRange: [0, 0.35, 1], outputRange: [0, 1, 1] }), transform: [{ translateX: a.interpolate({ inputRange: [0, 1], outputRange: [-Math.min(width, 460), 0] }) }] }]}>
          <KeyboardAvoidingView behavior={Platform.OS === "ios" ? "padding" : "height"} style={{ flex: 1 }}>
            <PageFrameProvider value={frame}><FeetProvider value={feet}><InnerContext.Provider value={inner}>{children}</InnerContext.Provider></FeetProvider></PageFrameProvider>
          </KeyboardAvoidingView>
          <StripOver rail={rail} left={insets.left} testID="net-strip-inner" />
        </Animated.View>
        <BarOver leave={() => { if (inside.current?.() || asks.current?.()) return false; leave(); return true; }} />
      </View>
      <ToastLayer feet={feet} edge={insets.bottom} />
    </Modal>
  );
}

/** A window from the foot, over the bar and over a page of its own. */
export function Win({ onClose, ...props }: React.ComponentProps<typeof Sheet>) {
  const close = useRef<(() => void) | null>(null), mine = props.closeRef ?? close, [feet] = useState(makeFeet), insets = useSafeAreaInsets();
  return (
    <Modal visible transparent onRequestClose={() => { if (props.closeDisabled || props.holdClose?.()) return; if (mine.current) mine.current(); else onClose(); }}>
      <FeetProvider value={feet}><Sheet {...props} closeRef={mine} onClose={onClose} /></FeetProvider>
      <ToastLayer feet={feet} edge={insets.bottom} />
    </Modal>
  );
}
