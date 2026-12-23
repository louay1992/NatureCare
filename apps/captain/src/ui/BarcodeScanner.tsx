// Barcode scanner sheet (owner batch, item 7). Journey: entry (scan button) → camera permission (asked once, denied,
// blocked → settings) → the live preview, not reading → the captain holds «اضغط باستمرار للمسح» (owner's decision,
// 7 December 2026: no more automatic reads, to cut wrong products) → the frame wakes and the line sweeps → one read
// locks the frame and the camera stops → the finger lifts → looking up → found (the caller closes or adds; the next pack
// needs a new press) / not found (the code, why, scan again) / failure (retry) → back. Lifting without a read checks
// nothing. TalkBack and VoiceOver open a short reading window with the button's action instead of a hold.
// Follow-ups (owner, 7 December 2026): on Android a held volume key works like the button (preference «زر الصوت يمسح
// الباركود»); the button counts the pieces added in this session (stock invoices); and only a code inside the bright
// window counts, the one nearest the middle among the codes caught in one short moment.
// Typing the code is always offered under the camera, and is the only way on the web build and without a camera.
// NatureCare identity and RTL by hand; reduced motion keeps every state without the line, the lock and the swaps.
import React, { useCallback, useContext, useEffect, useRef, useState } from "react";
import { AccessibilityInfo, Animated, AppState, BackHandler, Easing, Linking, Platform, Pressable, TextInput, View, useWindowDimensions } from "react-native";
import * as Haptics from "expo-haptics";
import { landRun, CountBadge, duration, ease } from "@naturecare/ui";
import { BarcodeCamera, cameraSupported, useCameraAccess, type CameraAccess, type CodeBox } from "./BarcodeCamera";
import { Button, Icon, Sheet, Text, UiContext, useMotion, useTheme } from "./primitives";
import { useAnimatedValue } from "./animation";
import { normalizeBarcode, validBarcode } from "../domain/stock";
import { idleTrigger, pickNearest, pressTrigger, readTrigger, releaseTrigger, triggerReading, type Size, type TriggerState } from "../domain/scanTrigger";
import { scanKeysAvailable, useScanKeys } from "../services/scanKeys";

const native = Platform.OS !== "web";
/** How long TalkBack's or VoiceOver's action keeps the camera reading when no finger can hold the button. */
const ACTION_WINDOW = 8000;
/** The short moment over which reads are gathered before the one nearest the middle is kept (a few camera frames). */
const MOMENT = 160;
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

/** The four corners of the scan frame; their colour says what the camera is doing (reading, found, not found). */
function Corners({ color }: { color: string }) {
  const arm = 26, w = 4;
  const corner = (pos: object, edges: object) => (
    <View pointerEvents="none" style={[{ position: "absolute", width: arm, height: arm, borderColor: color }, pos, edges]} />
  );
  return (
    <>
      {corner({ top: 0, right: 0 }, { borderTopWidth: w, borderRightWidth: w, borderTopRightRadius: 14 })}
      {corner({ top: 0, left: 0 }, { borderTopWidth: w, borderLeftWidth: w, borderTopLeftRadius: 14 })}
      {corner({ bottom: 0, right: 0 }, { borderBottomWidth: w, borderRightWidth: w, borderBottomRightRadius: 14 })}
      {corner({ bottom: 0, left: 0 }, { borderBottomWidth: w, borderLeftWidth: w, borderBottomLeftRadius: 14 })}
    </>
  );
}

/** The live viewfinder: dimmed edges and the frame. The frame sleeps (faint corners, no line) until the scan button is
 *  held; then it wakes and a gold line sweeps while it reads (waiting is the only loop). A read locks it. */
function Viewfinder({ phase, trigger, outside, torch, onTorch, onCode, onError }: {
  phase: Phase;
  trigger: TriggerState;
  /** The last moment caught only codes outside the window. */
  outside: boolean;
  torch: boolean;
  onTorch: () => void;
  onCode: (code: string, box: CodeBox | undefined, view: Size) => void;
  onError: () => void;
}) {
  const { colors } = useTheme();
  const motion = useMotion();
  const [frame, setFrame] = useState({ w: 0, h: 0 });
  const view = useRef<Size>({ width: 0, height: 0 });
  // A short phone keeps the result in view under the frame: the camera gives up height, never below 180.
  const { height: screen } = useWindowDimensions();
  const tall = Math.round(Math.min(248, Math.max(180, screen * 0.3)));
  const sweep = useAnimatedValue(0), lock = useAnimatedValue(1);
  const reading = phase.kind === "scanning" && triggerReading(trigger);
  const caught = phase.kind === "scanning" && !!trigger.code;
  const locked = caught || phase.kind === "looking";
  useEffect(() => {
    if (!motion || !reading || !frame.h) return;
    sweep.setValue(0);
    const loop = Animated.loop(Animated.sequence([
      Animated.timing(sweep, { toValue: 1, duration: duration.breathe, easing: ease.inOut, useNativeDriver: native }),
      Animated.timing(sweep, { toValue: 0, duration: duration.breathe, easing: ease.inOut, useNativeDriver: native }),
    ]));
    loop.start();
    return () => loop.stop();
  }, [motion, reading, frame.h, sweep]);
  // A read locks the frame: a short press-in and spring back, felt together with the haptic.
  useEffect(() => {
    if (!motion || !locked) return;
    Animated.sequence([
      Animated.timing(lock, { toValue: 0.94, duration: duration.press, easing: ease.out, useNativeDriver: native }),
      Animated.spring(lock, { toValue: 1, speed: 18, bounciness: 10, useNativeDriver: native }),
    ]).start();
  }, [locked, motion, lock]);
  const tint = phase.kind === "added" ? colors.green : phase.kind === "missing" || phase.kind === "failed" ? colors.warning
    : locked ? colors.accent : reading ? "#FFFFFF" : "rgba(255,255,255,0.45)";
  const shade = reading ? "rgba(4,22,12,0.48)" : "rgba(4,22,12,0.62)";
  const say = phase.kind === "looking" ? "جارٍ فحص المنتج…"
    : caught ? "تمت القراءة، ارفع إصبعك للفحص"
    : reading && outside ? "الباركود خارج الإطار، اجعله في المنتصف"
    : reading ? "وجّه الكاميرا إلى الباركود"
    : phase.kind === "scanning" ? "اضغط باستمرار على زر المسح للقراءة"
    // The outcome is said in the frame too, so it is seen where the eyes already are, even when the card is below.
    : phase.kind === "failed" ? "تعذّر البحث، أعد المحاولة" : phase.title;
  return (
    <View testID="barcode-viewfinder" onLayout={(e) => { view.current = { width: e.nativeEvent.layout.width, height: e.nativeEvent.layout.height }; }}
      style={{ height: tall, borderRadius: 20, overflow: "hidden", backgroundColor: colors.navy }}>
      <BarcodeCamera paused={!reading} torch={torch} onCode={(code, box) => onCode(code, box, view.current)} onError={onError} />
      <View pointerEvents="none" style={{ position: "absolute", top: 0, right: 0, left: 0, bottom: 0, alignItems: "center", justifyContent: "center" }}>
        <View style={{ position: "absolute", top: 0, right: 0, left: 0, height: "22%", backgroundColor: shade }} />
        <View style={{ position: "absolute", bottom: 0, right: 0, left: 0, height: "22%", backgroundColor: shade }} />
        <View style={{ position: "absolute", top: "22%", bottom: "22%", right: 0, width: "9%", backgroundColor: shade }} />
        <View style={{ position: "absolute", top: "22%", bottom: "22%", left: 0, width: "9%", backgroundColor: shade }} />
        <Animated.View onLayout={(e) => setFrame({ w: e.nativeEvent.layout.width, h: e.nativeEvent.layout.height })}
          style={{ width: "82%", height: "56%", transform: [{ scale: lock }] }}>
          <Corners color={tint} />
          {reading ? (
            <Animated.View style={{ position: "absolute", right: 14, left: 14, height: 2, borderRadius: 1, backgroundColor: colors.accent,
              shadowColor: colors.accent, shadowOpacity: 0.9, shadowRadius: 6, elevation: 3,
              top: motion ? 0 : frame.h / 2,
              transform: motion ? [{ translateY: sweep.interpolate({ inputRange: [0, 1], outputRange: [10, Math.max(10, frame.h - 12)] }) }] : [] }} />
          ) : null}
          {caught ? (
            <View style={{ position: "absolute", top: 0, right: 0, left: 0, bottom: 0, alignItems: "center", justifyContent: "center" }}>
              <View style={{ backgroundColor: "rgba(4,22,12,0.72)", borderRadius: 12, paddingHorizontal: 12, paddingVertical: 2 }}>
                <Text style={{ color: "#FFFFFF", fontWeight: "700", fontSize: 16, fontVariant: ["tabular-nums"], writingDirection: "ltr" }}>{trigger.code}</Text>
              </View>
            </View>
          ) : null}
        </Animated.View>
      </View>
      <View pointerEvents="none" style={{ position: "absolute", top: 12, right: 0, left: 0, alignItems: "center" }}>
        <View style={{ maxWidth: "88%", backgroundColor: "rgba(4,22,12,0.62)", borderRadius: 14, paddingHorizontal: 12 }}>
          <Text numberOfLines={2} style={{ color: "#FFFFFF", fontSize: 13, lineHeight: 24, textAlign: "center" }}>{say}</Text>
        </View>
      </View>
      <Pressable accessibilityRole="switch" accessibilityLabel="ضوء الكاميرا" accessibilityState={{ checked: torch }} onPress={onTorch} hitSlop={6}
        style={({ pressed }) => ({ position: "absolute", bottom: 12, left: 12, width: 48, height: 48, borderRadius: 24,
          alignItems: "center", justifyContent: "center", backgroundColor: torch ? colors.accent : "rgba(255,255,255,0.18)",
          borderWidth: 1, borderColor: "rgba(255,255,255,0.35)", transform: [{ scale: pressed ? 0.94 : 1 }] })}>
        <Icon name="flash" size={22} color={torch ? colors.onAccent : "#FFFFFF"} />
      </Pressable>
    </View>
  );
}

/** The hold-to-scan trigger, pinned at the foot of the sheet within thumb reach (outside the scroll, so a slight drift
 *  of the thumb never hands the touch to the list). It sinks while held and says what the camera is doing; its action
 *  opens a short reading window for screen readers. */
function ScanTrigger({ trigger, busy, count, onPress, onRelease, onAction }: {
  trigger: TriggerState;
  busy: boolean;
  /** Pieces added in this session (stock invoices); the badge hides at zero. */
  count: number;
  onPress: () => void;
  onRelease: () => void;
  onAction: () => void;
}) {
  const { colors, s } = useTheme();
  const motion = useMotion();
  const v = useAnimatedValue(1), sink = useAnimatedValue(0);
  const caught = !!trigger.code;
  const fill = caught ? colors.green : trigger.holding ? colors.accent : colors.action;
  const ink = trigger.holding && !caught ? colors.onAccent : "#fff";
  const edge = trigger.holding && !caught ? "#A9833D" : colors.navy;
  const label = busy ? "جارٍ فحص المنتج…" : caught ? "ارفع إصبعك لفحص المنتج" : trigger.holding ? "يقرأ الآن… وجّه الكاميرا" : "اضغط باستمرار للمسح";
  const down = (to: number) => {
    if (!motion) return;
    Animated.parallel([
      Animated.spring(v, { toValue: to ? 0.97 : 1, useNativeDriver: native, speed: to ? 40 : 20, bounciness: to ? 0 : 8 }),
      Animated.timing(sink, { toValue: to ? 2 : 0, duration: to ? 90 : 140, useNativeDriver: native }),
    ]).start();
  };
  return (
    <Animated.View style={{ transform: [{ scale: v }] }}>
      <Pressable
        testID="barcode-trigger"
        accessibilityRole="button"
        accessibilityLabel={"مسح الباركود بالضغط المستمر" + (count ? "، أُضيف " + count + " في هذه الجلسة" : "")}
        accessibilityHint="اضغط باستمرار ووجّه الكاميرا إلى الباركود، ثم ارفع إصبعك لفحص المنتج."
        accessibilityState={{ disabled: busy, busy }}
        accessibilityActions={[{ name: "activate", label: "مسح الباركود" }]}
        onAccessibilityAction={(e) => { if (e.nativeEvent.actionName === "activate") onAction(); }}
        disabled={busy}
        onPressIn={() => { down(1); onPress(); }}
        onPressOut={() => { down(0); onRelease(); }}
        style={[{ borderRadius: 32, backgroundColor: edge, paddingBottom: 3 }, busy && { opacity: 0.55 }]}
      >
        <Animated.View style={[s.button, { minHeight: 60, borderRadius: 30, backgroundColor: fill, borderColor: fill, transform: [{ translateY: sink }] }]}>
          <View style={{ flexShrink: 0 }}>
            <Icon name={caught ? "checkc" : "scan"} color={ink} size={24} />
          </View>
          <Text numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.75} style={[s.buttonText, { color: ink, fontSize: 17 }]}>{label}</Text>
        </Animated.View>
        <CountBadge count={count} tone="gold" testID="barcode-added-count" style={{ top: -6, left: 14, minWidth: 24, height: 24, borderRadius: 12 }} />
      </Pressable>
    </Animated.View>
  );
}

/** Why there is no viewfinder: asking, refused, blocked (settings), no camera on this device, or it failed to start. */
function CameraNotice({ access, failed, onAllow, onRetry }: { access: CameraAccess; failed: boolean; onAllow: () => void; onRetry: () => void }) {
  const { colors } = useTheme();
  const [title, detail] = failed ? ["تعذّر تشغيل الكاميرا", "أغلق التطبيقات التي تستخدم الكاميرا ثم أعد المحاولة، أو اكتب الرقم في الأسفل."]
    : access === "unsupported" ? ["المسح بالكاميرا متاح في تطبيق الهاتف", "اكتب الرقم المطبوع تحت خطوط الباركود."]
    : access === "unknown" ? ["جارٍ طلب إذن الكاميرا…", "نستخدم الكاميرا لقراءة باركود المنتجات فقط."]
    : access === "blocked" ? ["الكاميرا مرفوضة لهذا التطبيق", "فعّل إذن الكاميرا من إعدادات الهاتف، أو اكتب الرقم في الأسفل."]
    : ["نحتاج إذن الكاميرا", "اسمح للتطبيق باستخدام الكاميرا لقراءة الباركود، أو اكتب الرقم في الأسفل."];
  return (
    <View testID="barcode-camera-notice" accessibilityLiveRegion="polite"
      style={{ borderRadius: 20, backgroundColor: colors.soft, borderWidth: 1, borderColor: colors.border, padding: 18, alignItems: "center", gap: 8 }}>
      <View style={{ width: 64, height: 64, borderRadius: 32, backgroundColor: colors.card, alignItems: "center", justifyContent: "center" }}>
        <Icon name={access === "unsupported" ? "scan" : "camera"} size={30} color={failed || access === "blocked" ? colors.warning : colors.primary} />
      </View>
      <Text style={{ fontWeight: "700", fontSize: 16, textAlign: "center" }}>{title}</Text>
      <Text style={{ color: colors.muted, textAlign: "center", fontSize: 14 }}>{detail}</Text>
      {failed ? <Button label="إعادة المحاولة" icon="refresh" outline onPress={onRetry} />
        : access === "denied" ? <Button label="السماح بالكاميرا" icon="camera" onPress={onAllow} />
        : access === "blocked" ? <Button label="فتح الإعدادات" icon="sliders" outline onPress={() => void Linking.openSettings().catch(() => {})} />
        : null}
    </View>
  );
}

/** The result of the last code, read or typed. Each new state rises in; reduced motion swaps it in place. */
function Result({ phase, volume, onAgain }: { phase: Phase; volume: boolean; onAgain: () => void }) {
  const { colors } = useTheme();
  const motion = useMotion();
  const v = useAnimatedValue(1);
  const pulse = useAnimatedValue(1);
  useEffect(() => {
    if (!motion) { v.setValue(1); return; }
    v.setValue(0);
    return landRun(Animated.timing(v, { toValue: 1, duration: duration.enter, easing: ease.out, useNativeDriver: native }), () => v.setValue(1), duration.enter);
  }, [phase.kind, motion, v]);
  useEffect(() => {
    if (!motion || phase.kind !== "looking") return;
    const loop = Animated.loop(Animated.sequence([
      Animated.timing(pulse, { toValue: 0.35, duration: 520, easing: Easing.inOut(Easing.sin), useNativeDriver: native }),
      Animated.timing(pulse, { toValue: 1, duration: 520, easing: Easing.inOut(Easing.sin), useNativeDriver: native }),
    ]));
    loop.start();
    return () => { loop.stop(); pulse.setValue(1); };
  }, [phase.kind, motion, pulse]);
  const style = { opacity: v, transform: [{ translateY: v.interpolate({ inputRange: [0, 1], outputRange: [8, 0] }) }] };
  if (phase.kind === "scanning")
    return <Text style={{ color: colors.muted, fontSize: 14, textAlign: "center" }}>{volume ? "لا يُقرأ أي باركود إلا وأنت تضغط على زر المسح أو زر الصوت، ويُفحص المنتج حين ترفع إصبعك."
      : "لا يُقرأ أي باركود إلا وأنت تضغط على زر المسح، ويُفحص المنتج حين ترفع إصبعك."}</Text>;
  if (phase.kind === "looking")
    return (
      <Animated.View style={[style, { flexDirection: "row-reverse", alignItems: "center", gap: 10, justifyContent: "center", minHeight: 44 }]}
        accessibilityLiveRegion="polite" accessibilityLabel={"جارٍ البحث عن " + phase.code}>
        <Animated.View style={{ width: 10, height: 10, borderRadius: 5, backgroundColor: colors.accent, opacity: pulse }} />
        <Text style={{ color: colors.muted, fontSize: 14 }}>جارٍ البحث عن</Text>
        <Text style={{ fontWeight: "700", fontSize: 14, fontVariant: ["tabular-nums"], writingDirection: "ltr" }}>{phase.code}</Text>
      </Animated.View>
    );
  const good = phase.kind === "added";
  const tone = good ? { ink: colors.green, fill: colors.successFill } : { ink: colors.warning, fill: colors.warningFill };
  const title = phase.kind === "failed" ? "تعذّر البحث" : phase.title;
  const detail = phase.kind === "failed" ? phase.message : phase.detail;
  return (
    <Animated.View testID="barcode-result" accessibilityLiveRegion="polite"
      style={[style, { flexDirection: "row-reverse", gap: 12, alignItems: "flex-start", backgroundColor: tone.fill, borderRadius: 16, padding: 14 }]}>
      <View style={{ width: 40, height: 40, borderRadius: 20, backgroundColor: colors.card, alignItems: "center", justifyContent: "center" }}>
        <Icon name={good ? "checkc" : phase.kind === "failed" ? "refresh" : "search"} size={22} color={tone.ink} />
      </View>
      <View style={{ flex: 1, gap: 2 }}>
        <Text style={{ fontWeight: "700", color: tone.ink, fontSize: 15 }}>{title}</Text>
        {detail ? <Text style={{ color: colors.text, fontSize: 14 }}>{detail}</Text> : null}
        <Text style={{ color: colors.muted, fontSize: 13, fontVariant: ["tabular-nums"] }}>الباركود {phase.code}</Text>
        {!good ? (
          <Pressable accessibilityRole="button" accessibilityLabel={phase.kind === "failed" ? "إعادة المحاولة" : "امسح مرة أخرى"} onPress={onAgain} hitSlop={8}
            style={{ alignSelf: "flex-end", minHeight: 40, justifyContent: "center" }}>
            <Text style={{ color: colors.action, fontWeight: "700", fontSize: 14 }}>{phase.kind === "failed" ? "إعادة المحاولة" : "امسح مرة أخرى"}</Text>
          </Pressable>
        ) : null}
      </View>
    </Animated.View>
  );
}

export function BarcodeScanner({ title = "مسح باركود", hint, onCode, onClose }: {
  title?: string;
  /** One line above the camera: what a scan does here. */
  hint?: string;
  /** Looks the code up; the scanner shows what came back. */
  onCode: (code: string) => Promise<ScanOutcome>;
  onClose: () => void;
}) {
  const { colors, s } = useTheme();
  const { prefs } = useContext(UiContext);
  const { access, request } = useCameraAccess();
  const [failed, setFailed] = useState(false);
  const [mount, setMount] = useState(0);
  const [torch, setTorch] = useState(false);
  const [phase, setPhase] = useState<Phase>({ kind: "scanning" });
  const [typed, setTyped] = useState("");
  const [typedError, setTypedError] = useState("");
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
  // Android back closes the scanner first; the window underneath (an invoice form) stays as it was.
  useEffect(() => {
    const sub = BackHandler.addEventListener("hardwareBackPress", () => { onClose(); return true; });
    return () => sub.remove();
  }, [onClose]);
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
      setTypedError("اكتب الرقم كما هو تحت الباركود: من 4 إلى 64 رقماً أو حرفاً لاتينياً.");
      return;
    }
    setTypedError("");
    void look(typed);
  };
  const again = () => {
    if (phase.kind === "failed") {
      void look(phase.code);
      return;
    }
    setPhase({ kind: "scanning" });
  };
  const live = cameraSupported && access === "granted" && !failed;
  const volume = live && scanKeysAvailable && prefs.scanVolumeKey;
  // A held volume key is the same trigger as the button; it never fires while a code is being looked up.
  useScanKeys(volume, press, release);
  return (
    <Sheet title={title} onClose={onClose}
      footer={live ? <ScanTrigger trigger={trigger} busy={phase.kind === "looking"} count={added} onPress={press} onRelease={release} onAction={action} /> : undefined}>
      <View testID="barcode-scanner" style={{ gap: 14 }}>
        {hint ? <Text style={{ color: colors.muted, fontSize: 14 }}>{hint}</Text> : null}
        {live ? (
          <Viewfinder key={mount} phase={phase} trigger={trigger} outside={outside} torch={torch} onTorch={() => setTorch((t) => !t)} onCode={read} onError={() => setFailed(true)} />
        ) : (
          <CameraNotice access={access} failed={failed} onAllow={() => void request().catch(() => {})}
            onRetry={() => { setFailed(false); setMount((n) => n + 1); }} />
        )}
        {live || phase.kind !== "scanning" ? <Result phase={phase} volume={volume} onAgain={again} /> : null}
        <View style={[s.row, { gap: 10 }]}>
          <View style={{ flex: 1, height: 1, backgroundColor: colors.border }} />
          <Text style={{ color: colors.muted, fontSize: 13 }}>{live ? "أو اكتب الرقم" : "اكتب الرقم"}</Text>
          <View style={{ flex: 1, height: 1, backgroundColor: colors.border }} />
        </View>
        <View style={[s.row, { gap: 10, alignItems: "flex-start" }]}>
          <View style={{ flex: 1, minWidth: 0 }}>
            <TextInput
              testID="barcode-input"
              accessibilityLabel="رقم الباركود"
              value={typed}
              onChangeText={(t) => { setTyped(t.slice(0, 80)); if (typedError) setTypedError(""); }}
              onSubmitEditing={submitTyped}
              placeholder="مثال 6291041500213"
              placeholderTextColor={colors.muted}
              autoCapitalize="characters"
              autoCorrect={false}
              returnKeyType="search"
              style={[s.input, { textAlign: "center", fontVariant: ["tabular-nums"], borderColor: typedError ? colors.red : colors.field },
                Platform.OS === "web" ? ({ outlineStyle: "none" } as object) : null]}
            />
          </View>
          <Button label="بحث" icon="search" outline disabled={phase.kind === "looking" || !typed.trim()} onPress={submitTyped} />
        </View>
        {typedError ? <Text accessibilityRole="alert" style={{ color: colors.red, fontSize: 13 }}>{typedError}</Text> : null}
      </View>
    </Sheet>
  );
}
