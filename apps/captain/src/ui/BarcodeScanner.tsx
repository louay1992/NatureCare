// The camera page (owner batch, item 7), in the approved design: dark whatever his colours are, the camera between a bar and one gold button.
// It opens over any page or window. Journey: entry (scan button) → camera permission (asked once, denied,
// blocked → settings) → the live preview, not reading → the captain holds «اضغط باستمرار للمسح» (owner's decision,
// 7 December 2026: no more automatic reads, to cut wrong products) → the frame wakes and the line sweeps → one read
// locks the frame and the camera stops → the finger lifts → looking up → found (the caller closes or adds; the next pack
// needs a new press) / not found (the code, why, scan again) / failure (retry) → back. Lifting without a read checks
// nothing. TalkBack and VoiceOver open a short reading window with the button's action instead of a hold.
// Follow-ups (owner, 7 December 2026): on Android a held volume key works like the button (preference «زر الصوت يمسح
// الباركود»); the button counts the pieces added in this session (stock invoices); and only a code inside the bright
// window counts, the one nearest the middle among the codes caught in one short moment.
// Typing the number under the lines is always one press away, and is the only way on the web build and without a camera.
// NatureCare identity and RTL by hand; reduced motion keeps every state without the line, the lock and the swaps.
import React, { useCallback, useContext, useEffect, useRef, useState } from "react";
import { AccessibilityInfo, Animated, AppState, Keyboard, KeyboardAvoidingView, Linking, Modal, Platform, Pressable, StyleSheet, View, TextInput } from "react-native";
import { StatusBar } from "expo-status-bar";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import * as Haptics from "expo-haptics";
import { alpha, duration, ease, Field, isBig, L, landRun, leaf, LeafButton, LeafIcon, NatureCareUIProvider, useLeaf, useLetters, useUITheme } from "@naturecare/ui";
import { settled } from "@naturecare/ui/src/leaf/spring";
import { BarcodeCamera, cameraSupported, useCameraAccess, type CameraAccess, type CodeBox } from "./BarcodeCamera";
import { UiContext, useMotion } from "./base";
import { useAnimatedValue } from "./animation";
import { leafOf, palettes } from "./palettes";
import { countAr } from "../domain/goods";
import { normalizeBarcode, validBarcode } from "../domain/stock";
import { idleTrigger, pickNearest, pressTrigger, readTrigger, releaseTrigger, scanWindow, triggerReading, type Size, type TriggerState } from "../domain/scanTrigger";
import { scanKeysAvailable, useScanKeys } from "../services/scanKeys";

const native = Platform.OS !== "web", OPEN = 300, SHUT = 200;
/** How long TalkBack's or VoiceOver's action keeps the camera reading when no finger can hold the button. */
const ACTION_WINDOW = 8000;
/** The short moment over which reads are gathered before the one nearest the middle is kept (a few camera frames). */
const MOMENT = 160;
const TIMES = { one: "قطعة واحدة", two: "قطعتان", few: "قطع", many: "قطعة" };
/** What the caller did with a code: closed the scanner, added the product and wants the next one, or found nothing. */
export type ScanOutcome =
  | { kind: "close" }
  | { kind: "added"; title: string; detail?: string }
  | { kind: "missing"; title: string; detail?: string };
type Phase =
  | { kind: "scanning" }
  | { kind: "looking"; code: string }
  | { kind: "added"; code: string; title: string; detail?: string }
  | { kind: "missing"; code: string; title: string; detail?: string }
  | { kind: "failed"; code: string; message: string };

const percent = (n: number) => `${Math.round(n * 1000) / 10}%` as const;
const SIDE = percent(scanWindow.left), EDGE = percent(scanWindow.top);

/** The four corners of what the camera reads: a code outside them never counts. The sharp one is the leaf's. */
function Corners({ color }: { color: string }) {
  const arm = 44, w = 3, base = { position: "absolute" as const, width: arm, height: arm, borderColor: color };
  return (
    <>
      <View style={[base, { top: 0, right: 0, borderTopWidth: w, borderRightWidth: w, borderTopRightRadius: 32 }]} />
      <View style={[base, { top: 0, left: 0, borderTopWidth: w, borderLeftWidth: w, borderTopLeftRadius: 32 }]} />
      <View style={[base, { bottom: 0, right: 0, borderBottomWidth: w, borderRightWidth: w, borderBottomRightRadius: 32 }]} />
      <View style={[base, { bottom: 0, left: 0, borderBottomWidth: w, borderLeftWidth: w, borderBottomLeftRadius: 11 }]} />
    </>
  );
}

/** What the camera sees. It sleeps until the button is held; then a line of light sweeps while it reads, and a read locks the frame. */
function Viewfinder({ phase, trigger, torch, onCode, onError }: { phase: Phase; trigger: TriggerState; torch: boolean; onCode: (code: string, box: CodeBox | undefined, view: Size) => void; onError: () => void }) {
  const c = useLeaf(), motion = useMotion(), [tall, setTall] = useState(0), view = useRef<Size>({ width: 0, height: 0 }), sweep = useAnimatedValue(0), lock = useAnimatedValue(1);
  const reading = phase.kind === "scanning" && triggerReading(trigger), caught = phase.kind === "scanning" && !!trigger.code, locked = caught || phase.kind === "looking";
  useEffect(() => {
    if (!motion || !reading || !tall) return;
    sweep.setValue(0);
    const loop = Animated.loop(Animated.sequence([
      Animated.timing(sweep, { toValue: 1, duration: duration.breathe, easing: ease.inOut, useNativeDriver: native }),
      Animated.timing(sweep, { toValue: 0, duration: duration.breathe, easing: ease.inOut, useNativeDriver: native }),
    ]));
    loop.start();
    return () => loop.stop();
  }, [motion, reading, tall, sweep]);
  // A read locks the frame: a short press-in and back, felt together with the haptic.
  useEffect(() => {
    if (!motion || !locked) return;
    Animated.sequence([
      Animated.timing(lock, { toValue: 0.95, duration: duration.press, easing: ease.out, useNativeDriver: native }),
      Animated.spring(lock, { toValue: 1, speed: 18, bounciness: 6, useNativeDriver: native }),
    ]).start();
  }, [locked, motion, lock]);
  const tint = phase.kind === "missing" || phase.kind === "failed" ? c.red : locked || phase.kind === "added" || reading ? c.lit : alpha(c.lit, 0.62), shade = { position: "absolute" as const, backgroundColor: alpha(c.bg, reading ? 0.5 : 0.34) };
  return (
    <View testID="barcode-viewfinder" onLayout={(event) => { view.current = { width: event.nativeEvent.layout.width, height: event.nativeEvent.layout.height }; }}
      style={{ flex: 1, borderRadius: 44, borderBottomLeftRadius: 15, overflow: "hidden", backgroundColor: c.wash }}>
      <BarcodeCamera paused={!reading} torch={torch} onCode={(code, box) => onCode(code, box, view.current)} onError={onError} />
      <View pointerEvents="none" style={StyleSheet.absoluteFill}>
        <View style={[shade, { top: 0, right: 0, left: 0, height: EDGE }]} />
        <View style={[shade, { bottom: 0, right: 0, left: 0, height: EDGE }]} />
        <View style={[shade, { top: EDGE, bottom: EDGE, right: 0, width: SIDE }]} />
        <View style={[shade, { top: EDGE, bottom: EDGE, left: 0, width: SIDE }]} />
        <Animated.View onLayout={(event) => setTall(event.nativeEvent.layout.height)} style={{ position: "absolute", top: EDGE, bottom: EDGE, right: SIDE, left: SIDE, transform: [{ scale: lock }] }}>
          <Corners color={tint} />
          {reading && <Animated.View style={{ position: "absolute", right: 18, left: 18, height: 2, borderRadius: 1, backgroundColor: c.lit, top: motion ? 0 : tall / 2, transform: motion ? [{ translateY: sweep.interpolate({ inputRange: [0, 1], outputRange: [16, Math.max(16, tall - 18)] }) }] : [] }} />}
        </Animated.View>
      </View>
    </View>
  );
}

/** Read while it is held: at the foot, within the thumb's reach. It says what the camera is doing; its action opens a short reading window for
 *  screen readers. */
function ScanTrigger({ trigger, busy, volume, count, onPress, onRelease, onAction }: { trigger: TriggerState; busy: boolean; volume: boolean; count: number; onPress: () => void; onRelease: () => void; onAction: () => void }) {
  const c = useLeaf(), motion = useMotion(), v = useAnimatedValue(1), caught = !!trigger.code, ground = caught ? c.lit : c.accent, ink = caught ? c.onLit : c.onAccent;
  const [title, note] = busy ? ["نبحث عن الصنف", ""] : caught ? ["ارفع إصبعك", "قُرئ الباركود"] : trigger.holding ? ["يقرأ الآن", "وجّه الكاميرا إلى الباركود"] : ["اضغط للمسح", volume ? "أو اضغط زر الصوت" : "ثم ارفع إصبعك"];
  const down = (to: number) => { if (motion) Animated.spring(v, { toValue: to ? 0.975 : 1, useNativeDriver: native, speed: to ? 40 : 20, bounciness: to ? 0 : 5 }).start(); };
  return (
    <Animated.View style={{ transform: [{ scale: v }] }}>
      <Pressable testID="barcode-trigger" accessibilityRole="button" accessibilityLabel={"مسح الباركود بالضغط المستمر" + (count ? `، أُضيف ${countAr(count, TIMES)}` : "")}
        accessibilityHint="اضغط باستمرار ووجّه الكاميرا إلى الباركود، ثم ارفع إصبعك لفحص المنتج." accessibilityState={{ disabled: busy, busy }}
        accessibilityActions={[{ name: "activate", label: "مسح الباركود" }]} onAccessibilityAction={(event) => { if (event.nativeEvent.actionName === "activate") onAction(); }}
        disabled={busy} onPressIn={() => { down(1); onPress(); }} onPressOut={() => { down(0); onRelease(); }}
        style={[leaf("cta"), { minHeight: 66, paddingVertical: 8, paddingHorizontal: 18, flexDirection: "row-reverse", alignItems: "center", justifyContent: "center", gap: 12, backgroundColor: ground, opacity: busy ? 0.55 : 1 }]}>
        <LeafIcon name={caught ? "check" : "scan"} size={24} color={ink} />
        <View style={{ flexShrink: 1 }}><L center size={18} weight={700} color={ink} style={{ lineHeight: undefined }}>{title}</L>{!!note && <L center size={13} color={ink} style={{ lineHeight: undefined }}>{note}</L>}</View>
      </Pressable>
    </Animated.View>
  );
}

/** Why there is no picture: asking, refused, blocked (settings), no camera on this device, or it did not start. */
function CameraNotice({ access, failed, onAllow, onRetry }: { access: CameraAccess; failed: boolean; onAllow: () => void; onRetry: () => void }) {
  const c = useLeaf();
  const [icon, title, detail] = failed ? ["camera", "الكاميرا مشغولة بتطبيق آخر", "أغلق التطبيقات التي تستخدمها ثم أعد المحاولة، أو اكتب الرقم في الأسفل."]
    : access === "unsupported" ? ["scan", "المسح بالكاميرا متاح في تطبيق الهاتف", "اكتب الرقم المطبوع تحت خطوط الباركود."]
    : access === "unknown" ? ["camera", "نطلب إذن الكاميرا", "نقرأ بها باركود المنتجات فقط، ولا نحفظ صوراً."]
    : access === "blocked" ? ["lock", "الكاميرا مرفوضة لهذا التطبيق", "فعّلها من إعدادات الهاتف، أو اكتب الرقم في الأسفل."]
    : ["camera", "نحتاج إذن الكاميرا", "نقرأ بها باركود المنتجات فقط، ولا نحفظ صوراً."];
  return (
    <View testID="barcode-camera-notice" accessibilityLiveRegion="polite" style={{ flex: 1, alignItems: "center", justifyContent: "center", paddingHorizontal: 8, gap: 8 }}>
      <LeafIcon name={icon} size={42} color={c.lit} />
      <L center size={20} weight={700}>{title}</L>
      <L center style={{ maxWidth: 300 }}>{detail}</L>
      <View style={{ alignSelf: "stretch", marginTop: 8 }}>
        {failed ? <LeafButton kind="gold" icon="refresh" label="أعد المحاولة" name="إعادة المحاولة" onPress={onRetry} />
          : access === "denied" ? <LeafButton kind="gold" label="اسمح بالكاميرا" name="السماح بالكاميرا" onPress={onAllow} />
          : access === "blocked" ? <LeafButton kind="gold" label="افتح إعدادات الهاتف" name="فتح الإعدادات" onPress={() => void Linking.openSettings().catch(() => {})} /> : null}
      </View>
    </View>
  );
}

/** What it is doing and what came of the last code, in one place that keeps its height. Each new word rises in. */
function Saying({ phase, trigger, outside, live, onRetry }: { phase: Phase; trigger: TriggerState; /** The last moment caught only codes outside the frame. */ outside: boolean; live: boolean; onRetry: () => void }) {
  const c = useLeaf(), motion = useMotion(), v = useAnimatedValue(1), after = phase.kind !== "scanning";
  const says: { icon?: string; tone?: string; title: string; detail?: string } | null = phase.kind === "looking" ? { icon: "search", tone: c.accent, title: "نبحث عن الصنف", detail: phase.code }
    : phase.kind === "failed" ? { icon: "unavailable", tone: c.red, title: "تعذّر البحث", detail: phase.message }
    : phase.kind === "missing" ? { icon: "unavailable", tone: c.red, title: phase.title, detail: phase.detail }
    : phase.kind === "added" ? { icon: "checkc", tone: c.lit, title: phase.title, detail: phase.detail }
    : !live ? null : trigger.code ? { icon: "checkc", tone: c.lit, title: "قُرئ الباركود", detail: trigger.code } : trigger.holding && outside ? { icon: "unavailable", tone: c.accent, title: "الباركود خارج الإطار", detail: "اجعله في المنتصف" }
    : { title: "وجّه الكاميرا إلى الباركود", detail: "لا تقرأ إلا وأنت تضغط الزر" };
  useEffect(() => {
    if (!motion) { v.setValue(1); return; }
    v.setValue(0);
    return landRun(Animated.timing(v, { toValue: 1, duration: duration.enter, easing: ease.out, useNativeDriver: native }), () => v.setValue(1), duration.enter);
  }, [phase.kind, motion, v]);
  if (!says) return null;
  return (
    <Animated.View testID={after && phase.kind !== "looking" ? "barcode-result" : undefined} accessibilityLiveRegion="polite" style={{ minHeight: 76, paddingHorizontal: 24, paddingTop: 10, flexDirection: "row-reverse", alignItems: "flex-start", gap: 12, opacity: v, transform: [{ translateY: v.interpolate({ inputRange: [0, 1], outputRange: [6, 0] }) }] }}>
      {!!says.icon && <View style={{ paddingTop: 3 }}><LeafIcon name={says.icon} size={22} color={says.tone ?? c.text} /></View>}
      <View style={{ flex: 1, minWidth: 0 }}>
        <L weight={700}>{says.title}</L>
        {!!says.detail && <L color={c.muted}>{says.detail}</L>}
        {(phase.kind === "missing" || phase.kind === "failed") && <L size={13} color={c.muted}>{`الرقم ${phase.code}`}</L>}
      </View>
      {phase.kind === "failed" && <LeafButton kind="text" size="small" label="أعد البحث" name="إعادة المحاولة" onPress={onRetry} />}
    </Animated.View>
  );
}

type ScannerProps = {
  title?: string;
  /** What a scan does here, in one line. */ hint?: string;
  /** Looks the code up; the scanner shows what came back. */ onCode: (code: string) => Promise<ScanOutcome>;
  onClose: () => void;
};
/** Always in the night's colours: around a camera everything else is dark. */
export function BarcodeScanner(props: ScannerProps) {
  const theme = useUITheme(), motion = useMotion();
  return <NatureCareUIProvider theme={{ ...theme, leaf: NIGHT }} reduceMotion={!motion}><Camera {...props} /></NatureCareUIProvider>;
}
const NIGHT = leafOf(palettes.night);

function Camera({ title = "مسح باركود", hint, onCode, onClose }: ScannerProps) {
  const c = useLeaf(), insets = useSafeAreaInsets(), big = isBig(useLetters()), motion = useMotion();
  const { prefs } = useContext(UiContext);
  const { access, request } = useCameraAccess();
  const [failed, setFailed] = useState(false), [mount, setMount] = useState(0), [torch, setTorch] = useState(false);
  const [phase, setPhase] = useState<Phase>({ kind: "scanning" });
  const [typing, type] = useState(false), [typed, setTyped] = useState(""), [typedError, setTypedError] = useState(""), field = useRef<React.ElementRef<typeof TextInput>>(null);
  const [trigger, setTriggerState] = useState<TriggerState>(idleTrigger);
  const [outside, setOutside] = useState(false);
  const [added, setAdded] = useState(0);
  const moment = useRef<{ code: string; box?: CodeBox }[]>([]), momentView = useRef<Size>({ width: 0, height: 0 });
  const momentTimer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const triggerRef = useRef<TriggerState>(idleTrigger);
  const setTrigger = (next: TriggerState) => { triggerRef.current = next; setTriggerState(next); };
  const asked = useRef(false), busy = useRef(false), alive = useRef(true), viaAction = useRef(false);
  const resume = useRef<ReturnType<typeof setTimeout>>(undefined), actionTimer = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => () => { alive.current = false; clearTimeout(resume.current); clearTimeout(actionTimer.current); clearTimeout(momentTimer.current); }, []);
  // Leaving the app mid-press drops the press without checking anything: the release may never arrive.
  useEffect(() => {
    const sub = AppState.addEventListener("change", (state) => {
      if (state === "active") return;
      viaAction.current = false;
      clearTimeout(actionTimer.current);
      clearTimeout(momentTimer.current);
      moment.current = [];
      triggerRef.current = idleTrigger;
      setTriggerState(idleTrigger);
    });
    return () => sub.remove();
  }, []);
  // The captain asked to scan: the permission prompt opens at once, once.
  useEffect(() => {
    if (!cameraSupported || asked.current || access !== "unknown") return;
    asked.current = true;
    void request().catch(() => {});
  }, [access, request]);
  const feel = useCallback((kind: "success" | "warning" | "press" | "read") => {
    if (!prefs.haptics || !native) return;
    const done = kind === "press" ? Haptics.selectionAsync()
      : kind === "read" ? Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium)
      : Haptics.notificationAsync(kind === "success" ? Haptics.NotificationFeedbackType.Success : Haptics.NotificationFeedbackType.Warning);
    void done.catch(() => {});
  }, [prefs.haptics]);
  const look = useCallback(async (raw: string) => {
    const code = normalizeBarcode(raw);
    if (busy.current || !code) return;
    busy.current = true;
    clearTimeout(resume.current);
    setPhase({ kind: "looking", code });
    try {
      const outcome = await onCode(code);
      if (!alive.current) return;
      if (outcome.kind === "close") return;
      feel(outcome.kind === "added" ? "success" : "warning");
      if (outcome.kind === "added") setAdded((n) => n + 1);
      setPhase({ ...outcome, code });
      if (outcome.kind === "added") resume.current = setTimeout(() => { if (alive.current) setPhase({ kind: "scanning" }); }, 1600);
    } catch (e) {
      if (!alive.current) return;
      feel("warning");
      setPhase({ kind: "failed", code, message: e instanceof Error ? e.message : "تحقق من الاتصال ثم أعد المحاولة." });
    } finally {
      busy.current = false;
    }
  }, [onCode, feel]);
  // Hold-to-scan: a press wakes the camera (and clears the last result), a read is kept until the finger lifts, and the
  // lift checks it. Checking only after the lift matters: a found product closes this sheet, and closing it under a
  // finger that is still down leaves Android's touches stuck in the next window.
  const press = () => {
    if (busy.current) return;
    clearTimeout(resume.current);
    clearTimeout(actionTimer.current);
    viaAction.current = false;
    clearTimeout(momentTimer.current);
    moment.current = [];
    setOutside(false);
    setPhase((p) => (p.kind === "looking" ? p : { kind: "scanning" }));
    setTrigger(pressTrigger(triggerRef.current));
    feel("press");
  };
  // The moment's reads settle into one code: the one nearest the middle, never one outside the window.
  const settle = () => {
    clearTimeout(momentTimer.current);
    const reads = moment.current;
    moment.current = [];
    if (!reads.length) return;
    const code = pickNearest(reads, momentView.current);
    if (!code) { setOutside(true); return; }
    const next = readTrigger(triggerRef.current, code);
    if (next === triggerRef.current) return;
    setOutside(false);
    setTrigger(next);
    feel("read");
  };
  const release = () => {
    settle();
    const { state, code } = releaseTrigger(triggerRef.current);
    viaAction.current = false;
    clearTimeout(actionTimer.current);
    setTrigger(state);
    if (code) void look(code);
  };
  const read = (raw: string, box: CodeBox | undefined, view: Size) => {
    const code = normalizeBarcode(raw);
    if (!code || !triggerReading(triggerRef.current) || moment.current.length >= 30) return;
    momentView.current = view;
    moment.current.push({ code, box });
    if (moment.current.length > 1) return;
    momentTimer.current = setTimeout(() => {
      if (!alive.current) return;
      settle();
      if (viaAction.current && triggerRef.current.code) release();
    }, MOMENT);
  };
  // Screen readers cannot hold: their action opens a short reading window that checks the first code it catches.
  const action = () => {
    if (busy.current) return;
    press();
    viaAction.current = true;
    AccessibilityInfo.announceForAccessibility("الكاميرا تقرأ الآن، وجّهها إلى الباركود.");
    actionTimer.current = setTimeout(() => {
      if (!alive.current || !viaAction.current) return;
      viaAction.current = false;
      setTrigger(idleTrigger);
      AccessibilityInfo.announceForAccessibility("انتهت مهلة القراءة دون باركود.");
    }, ACTION_WINDOW);
  };
  const submitTyped = () => {
    if (!validBarcode(typed)) {
      setTypedError("اكتبه كما هو تحت الخطوط: من 4 إلى 64 رقماً أو حرفاً لاتينياً.");
      field.current?.focus();
      return;
    }
    setTypedError("");
    Keyboard.dismiss();
    void look(typed);
  };
  const live = cameraSupported && access === "granted" && !failed, writes = typing || access === "unsupported";
  const volume = live && !writes && scanKeysAvailable && prefs.scanVolumeKey;
  // A held volume key is the same trigger as the button; it never fires while a code is being looked up.
  useScanKeys(volume, press, release);
  // It comes up over what he was doing and goes back down to it.
  const a = useAnimatedValue(motion ? 0 : 1), moves = useRef(motion), closing = useRef(false), leaving = useRef<(() => void) | null>(null), gone = useRef(onClose);
  useEffect(() => { gone.current = onClose; });
  useEffect(() => {
    if (!moves.current) return () => leaving.current?.();
    const stop = landRun(Animated.timing(a, { toValue: 1, duration: OPEN, easing: settled, useNativeDriver: native, isInteraction: false }), () => { if (!closing.current) a.setValue(1); }, OPEN);
    return () => { stop?.(); leaving.current?.(); };
  }, [a]);
  const close = () => {
    if (closing.current) return;
    closing.current = true;
    if (!moves.current) { gone.current(); return; }
    leaving.current = landRun(Animated.timing(a, { toValue: 0, duration: SHUT, easing: settled, useNativeDriver: native, isInteraction: false }), () => gone.current(), SHUT);
  };
  const round = { width: 48, height: 48, borderRadius: 24, alignItems: "center" as const, justifyContent: "center" as const };
  return (
    <Modal visible transparent onRequestClose={close}>
      <StatusBar style="light" />
      <Animated.View testID="barcode-scanner" accessibilityViewIsModal onAccessibilityEscape={close} style={[StyleSheet.absoluteFill, { backgroundColor: c.bg, opacity: a.interpolate({ inputRange: [0, 0.4, 1], outputRange: [0, 1, 1] }), transform: [{ translateY: a.interpolate({ inputRange: [0, 1], outputRange: [90, 0] }) }] }]}>
        <KeyboardAvoidingView behavior={Platform.OS === "ios" ? "padding" : "height"} style={{ flex: 1, paddingTop: insets.top, paddingBottom: insets.bottom + 14, width: "100%", maxWidth: 520, alignSelf: "center" }}>
          <View style={{ flexDirection: "row-reverse", alignItems: "center", gap: 12, minHeight: 64, paddingHorizontal: 12 }}>
            <Pressable accessibilityRole="button" accessibilityLabel="إغلاق" onPress={close} style={({ pressed }) => [round, { backgroundColor: pressed ? c.pressed : c.tint }]}><LeafIcon name="x" size={21} color={c.text} /></Pressable>
            <L accessibilityRole="header" size={20} weight={700} numberOfLines={2} style={{ flex: 1, lineHeight: undefined }}>{title}</L>
            {live && <Pressable accessibilityRole="switch" accessibilityLabel="ضوء الكاميرا" accessibilityState={{ checked: torch }} aria-checked={torch} onPress={() => setTorch(!torch)} style={({ pressed }) => [round, { backgroundColor: torch ? c.accent : pressed ? c.pressed : c.tint }]}><LeafIcon name="flash" size={22} color={torch ? c.onAccent : c.text} /></Pressable>}
          </View>
          {!!hint && <L size={14} color={c.muted} style={{ paddingHorizontal: 24, paddingBottom: 8 }}>{hint}</L>}
          <View style={{ flex: 1, minHeight: 120, marginHorizontal: 20, marginTop: 4 }}>
            {live ? <Viewfinder key={mount} phase={phase} trigger={trigger} torch={torch} onCode={read} onError={() => setFailed(true)} />
              : <CameraNotice access={access} failed={failed} onAllow={() => void request().catch(() => {})} onRetry={() => { setFailed(false); setMount((n) => n + 1); }} />}
          </View>
          <Saying phase={phase} trigger={trigger} outside={outside} live={live} onRetry={() => { if (phase.kind === "failed") void look(phase.code); }} />
          <View style={{ paddingHorizontal: 20, paddingTop: 8, gap: 6 }}>
            {writes ? (
              <View>
                <View style={{ flexDirection: big ? "column" : "row-reverse", gap: 8 }}>
                  <Field ref={field} testID="barcode-input" name="رقم الباركود" placeholder="الرقم تحت الخطوط" autoFocus={typing} autoCapitalize="characters" autoCorrect={false} returnKeyType="search" value={typed} onChangeText={(text) => { setTyped(text.slice(0, 80)); if (typedError) setTypedError(""); }} onSubmitEditing={submitTyped} style={big ? undefined : { flex: 1, minWidth: 0 }} />
                  <LeafButton kind="gold" label="ابحث" name="بحث" busy={phase.kind === "looking"} soft={!typed.trim()} onPress={submitTyped} />
                </View>
                {!!typedError && <L accessibilityRole="alert" size={13} weight={700} color={c.red} style={{ marginTop: 4 }}>{typedError}</L>}
              </View>
            ) : live ? <ScanTrigger trigger={trigger} busy={phase.kind === "looking"} volume={volume} count={added} onPress={press} onRelease={release} onAction={action} /> : null}
            <View style={{ flexDirection: "row-reverse", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", minHeight: 48 }}>
              {access === "unsupported" ? <View /> : <LeafButton kind="text" size="small" label={writes ? "عد إلى الكاميرا" : "اكتب الرقم"} onPress={() => { type(!writes); setTypedError(""); if (writes) Keyboard.dismiss(); }} />}
              {added > 0 && <LeafButton testID="barcode-added-count" kind="text" size="small" icon="check" label={`أنهيت، ${countAr(added, TIMES)}`} onPress={close} />}
            </View>
          </View>
        </KeyboardAvoidingView>
      </Animated.View>
    </Modal>
  );
}
