import React, { useCallback, useEffect, useRef, type ComponentProps, type ReactNode, type RefObject } from "react";
import { Keyboard, Platform, ScrollView, StyleSheet, View, type StyleProp, type ViewStyle } from "react-native";
import {
  ArrowDownToLine, ArrowLeft, ChevronRight, CircleX, FilePenLine, Headset, Link2, Megaphone, PauseCircle, RefreshCw, Send, Wallet,
  type LucideIcon,
} from "lucide-react-native";
import { KeyboardRoom, Landing, NatureCareFlower, PlusWord, Stepper, type Meaning } from "@naturecare/ui";
import Animated, { FadeIn, FadeInLeft, FadeInRight, FadeInUp, FadeOut, FadeOutLeft, FadeOutRight, ReduceMotion } from "react-native-reanimated";
import { Banner, Button } from "../../design/kit";
import { BrandLoading } from "../../design/BrandLoading";
import { KeyboardFocus, type FieldRef } from "../../design/KeyboardFocus";
import { EASE_OUT, useReducedMotionSetting } from "../../design/motion";
import { usePalette } from "../../design/Theme";
import { motion, space } from "../../design/tokens";
import type { AdAction } from "./api";

const inlineLabels: Record<AdAction, string> = {
  request_page: "جارٍ تسجيل طلب التفويض…",
  page_confirm: "جارٍ تسجيل موافقتكِ…",
  disconnect_page: "جارٍ إزالة التفويض من إعلاناتي…",
  save_draft: "جارٍ حفظ تفاصيل الحملة…",
  submit: "جارٍ إرسال الحملة للمراجعة…",
  accept_quote: "جارٍ تأكيد حجز ميزانية الحملة…",
  cancel: "جارٍ التحقق من الإلغاء والحجز…",
  pause: "جارٍ إرسال طلب الإيقاف…",
  support: "جارٍ إرسال ملاحظتكِ للدعم…",
  duplicate: "جارٍ إنشاء المسودة الجديدة…",
  archive: "جارٍ أرشفة الحملة…",
  restore_archive: "جارٍ إعادة الحملة للقائمة…",
  simulate_connect: "جارٍ تشغيل الربط التجريبي…",
};

export type AdDirection = "forward" | "back" | "peer";
// On the web, Reanimated pins an element that entered with a custom keyframe (withInitialValues) to an absolute position
// once its cleanup timer runs, measured from where it arrived: a step opened while the page was scrolled would then sit
// over the content above it, out of reach. The web uses the plain presets; the phone keeps the shorter, softer arrival (16
// points, from 60 %) and plays it in the kit's Landing: Reanimated mounts an entering view at opacity 0 there whatever its
// initial values, and a lost last frame would leave a whole step, its Next button with it, unseen.
const webArrival = Platform.OS === "web";
const arriveForward = webArrival ? FadeInLeft.duration(motion.base).easing(EASE_OUT).reduceMotion(ReduceMotion.System) : undefined;
const arriveBack = webArrival ? FadeInRight.duration(motion.base).easing(EASE_OUT).reduceMotion(ReduceMotion.System) : undefined;
const leaveLeft = FadeOutLeft.duration(motion.fast).easing(EASE_OUT).reduceMotion(ReduceMotion.System)
  .withInitialValues({ opacity: 0.3 });
const leaveRight = FadeOutRight.duration(motion.fast).easing(EASE_OUT).reduceMotion(ReduceMotion.System)
  .withInitialValues({ opacity: 0.3 });
const brandArrival = FadeInUp.duration(motion.base).easing(EASE_OUT).reduceMotion(ReduceMotion.System);
const arrivePeer = webArrival ? FadeIn.duration(motion.fast).easing(EASE_OUT).reduceMotion(ReduceMotion.System) : undefined;
const phoneArrival = {
  forward: { from: { x: -16 }, start: 0.6, ms: motion.base },
  back: { from: { x: 16 }, start: 0.6, ms: motion.base },
  peer: { ms: motion.fast },
} as const;
const leavePeer = FadeOut.duration(motion.fast).easing(EASE_OUT).reduceMotion(ReduceMotion.System)
  .withInitialValues({ opacity: 0.3 });

/** The shell keeps its own outer navigation. RTL steps move toward the left; peer tabs simply settle in place. */
export function AdScene({ direction, style, children }: {
  direction: AdDirection;
  style?: StyleProp<ViewStyle>;
  children: ReactNode;
}) {
  const reduced = useReducedMotionSetting();
  const color = usePalette();
  const entering = direction === "forward" ? arriveForward : direction === "back" ? arriveBack : arrivePeer;
  const exiting = direction === "forward" ? leaveLeft : direction === "back" ? leaveRight : leavePeer;
  const trace = !reduced && <Animated.View exiting={exiting} style={[styles.departureTrace, { backgroundColor: color.brand }]}
    pointerEvents="none" accessible={false} aria-hidden importantForAccessibility="no-hide-descendants" />;
  if (!webArrival) return <Landing {...phoneArrival[direction]} style={style}>{children}{trace}</Landing>;
  return <Animated.View entering={reduced ? undefined : entering} style={style} collapsable={false}>
    {children}
    {/* Keep only a visual trace on departure. Retaining the outgoing panel would leave two active Next buttons on web. */}
    {trace}
  </Animated.View>;
}

export function AdsMark({ size = 27, inverse = false }: { size?: number; inverse?: boolean }) {
  const c = usePalette();
  const reduced = useReducedMotionSetting();
  const ink = inverse ? c.onHero : c.brand;
  return <Animated.View entering={reduced ? undefined : brandArrival} style={styles.mark} aria-hidden pointerEvents="none">
    <PlusWord cap={size < 24 ? 6 : 8} halo={null} relief={{ crest: ink, body: ink, edge: ink, side: ink, rim: ink }} />
    <NatureCareFlower size={size} color={ink} backing={null} />
  </Animated.View>;
}

export function AdWait({ label, action }: { label?: string; action?: AdAction }) {
  const text = action ? inlineLabels[action] : label ?? "جارٍ تحميل إعلاناتكِ…";
  return <View accessibilityLiveRegion="polite" testID="ads-working">
    <View testID="ads-working-mark"><BrandLoading compact size={32} label={text} /></View>
  </View>;
}

const outcomeTones = { done: "success", problem: "danger", attention: "warning", info: "info" } as const;
export function AdOutcome({ meaning, label, detail }: { meaning: Meaning; label: string; detail?: string }) {
  return <View accessibilityRole={meaning === "problem" ? "alert" : undefined} testID={"ads-outcome-" + meaning}>
    <Banner message={detail ? `${label}\n${detail}` : label} tone={outcomeTones[meaning]} />
  </View>;
}

type ActionMark = "identity" | "create" | "forward" | "back" | "send" | "save" | "fund" | "pause" | "cancel" | "receipt" | "help" | "retry";
const actions: Record<ActionMark, LucideIcon> = {
  identity: Link2, create: Megaphone, forward: ArrowLeft, back: ChevronRight, send: Send, save: FilePenLine,
  fund: Wallet, pause: PauseCircle, cancel: CircleX, receipt: ArrowDownToLine, help: Headset, retry: RefreshCw,
};

export function AdButton({ mark, variant, ...props }: Omit<ComponentProps<typeof Button>, "send" | "icon" | "brandIcon"> & {
  mark: ActionMark;
}) {
  const send = mark === "send" && (!variant || variant === "primary");
  return <Button {...props} variant={variant} send={send} icon={send ? undefined : actions[mark]} />;
}

export function AdStepper({ labels, step }: { labels: string[]; step: number }) {
  return <Stepper steps={labels} current={step} />;
}

export function AdScroll({ scroll, children, ...props }: ComponentProps<typeof ScrollView> & {
  scroll?: RefObject<React.ComponentRef<typeof ScrollView> | null>;
}) {
  const local = useRef<React.ComponentRef<typeof ScrollView>>(null);
  const viewport = useRef<React.ComponentRef<typeof View>>(null);
  const selected = useRef<FieldRef | undefined>(undefined);
  const offset = useRef(0);
  const frame = useRef(0);
  const list = scroll ?? local;
  const focused = useCallback((next?: FieldRef) => {
    if (next) selected.current = next;
    if (Platform.OS === "web") return;
    cancelAnimationFrame(frame.current);
    frame.current = requestAnimationFrame(() => {
      const field = selected.current?.current;
      const area = viewport.current;
      if (!field || !area || !list.current) return;
      area.measureInWindow((_x, y, _w, h) => field.measureInWindow((_left, top, _width, height) => {
        if (!height || !h) return;
        const keyboardY = Keyboard.metrics()?.screenY;
        const end = keyboardY ? Math.min(y + h, keyboardY) : y + h;
        const clippedBelow = top + height + space.lg - end;
        const clippedAbove = y + space.sm - top;
        if (clippedBelow > 0) list.current?.scrollTo({ y: offset.current + clippedBelow, animated: false });
        else if (clippedAbove > 0) list.current?.scrollTo({ y: Math.max(0, offset.current - clippedAbove), animated: false });
      }));
    });
  }, [list]);
  useEffect(() => {
    const show = Keyboard.addListener("keyboardDidShow", () => focused());
    const hide = Keyboard.addListener("keyboardDidHide", () => { selected.current = undefined; });
    return () => { show.remove(); hide.remove(); cancelAnimationFrame(frame.current); };
  }, [focused]);
  // The web: room for the on-screen keyboard (KeyboardRoom); the reveal above runs on the bridged Keyboard events.
  return <KeyboardRoom style={styles.flex} behavior={Platform.OS === "ios" ? "padding" : undefined}>
    <View ref={viewport} collapsable={false} style={styles.flex} onLayout={() => { if (Keyboard.isVisible()) focused(); }}>
      <KeyboardFocus.Provider value={focused}>
        <ScrollView {...props} ref={list} keyboardShouldPersistTaps="handled" keyboardDismissMode="on-drag"
          onScroll={(e) => { offset.current = e.nativeEvent.contentOffset.y; props.onScroll?.(e); }} scrollEventThrottle={32}>
          {children}
        </ScrollView>
      </KeyboardFocus.Provider>
    </View>
  </KeyboardRoom>;
}

const styles = StyleSheet.create({
  flex: { flex: 1, minWidth: 0 },
  mark: { alignItems: "center", justifyContent: "center", gap: space.xs },
  departureTrace: { position: "absolute", top: 0, right: 0, left: 0, height: StyleSheet.hairlineWidth, opacity: 0 },
});
