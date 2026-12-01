// Barcode scanner sheet (owner batch, item 7). Journey: entry (scan button) → camera permission (asked once, denied,
// blocked → settings) → viewfinder with a moving scan line → a read locks the frame → looking up → found (the caller
// closes or adds and the camera resumes) / not found (the code, why, scan again) / failure (retry) → back.
// Typing the code is always offered under the camera, and is the only way on the web build and without a camera.
// NatureCare identity and RTL by hand; reduced motion keeps every state without the line, the lock and the swaps.
import React, { useCallback, useContext, useEffect, useRef, useState } from "react";
import { Animated, BackHandler, Easing, Linking, Platform, Pressable, TextInput, View } from "react-native";
import * as Haptics from "expo-haptics";
import { duration, ease } from "@naturecare/ui";
import { BarcodeCamera, cameraSupported, useCameraAccess, type CameraAccess } from "./BarcodeCamera";
import { Button, Icon, Sheet, Text, UiContext, useMotion, useTheme } from "./primitives";
import { useAnimatedValue } from "./animation";
import { normalizeBarcode, validBarcode } from "../domain/stock";

const native = Platform.OS !== "web";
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

/** The live viewfinder: dimmed edges, the frame, a gold line sweeping while it reads (waiting is the only loop). */
function Viewfinder({ phase, torch, onTorch, onCode, onError }: {
  phase: Phase;
  torch: boolean;
  onTorch: () => void;
  onCode: (code: string) => void;
  onError: () => void;
}) {
  const { colors } = useTheme();
  const motion = useMotion();
  const [frame, setFrame] = useState({ w: 0, h: 0 });
  const sweep = useAnimatedValue(0), lock = useAnimatedValue(1);
  const reading = phase.kind === "scanning";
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
    if (!motion || phase.kind !== "looking") return;
    Animated.sequence([
      Animated.timing(lock, { toValue: 0.94, duration: duration.press, easing: ease.out, useNativeDriver: native }),
      Animated.spring(lock, { toValue: 1, speed: 18, bounciness: 10, useNativeDriver: native }),
    ]).start();
  }, [phase.kind, motion, lock]);
  const tint = phase.kind === "added" ? colors.green : phase.kind === "missing" || phase.kind === "failed" ? colors.warning
    : phase.kind === "looking" ? colors.accent : "#FFFFFF";
  const shade = "rgba(4,22,12,0.48)";
  return (
    <View testID="barcode-viewfinder" style={{ height: 248, borderRadius: 20, overflow: "hidden", backgroundColor: colors.navy }}>
      <BarcodeCamera paused={!reading} torch={torch} onCode={onCode} onError={onError} />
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
        </Animated.View>
      </View>
      <View pointerEvents="none" style={{ position: "absolute", top: 12, right: 0, left: 0, alignItems: "center" }}>
        <View style={{ backgroundColor: "rgba(4,22,12,0.62)", borderRadius: 14, paddingHorizontal: 12 }}>
          <Text style={{ color: "#FFFFFF", fontSize: 13, lineHeight: 24 }}>
            {phase.kind === "looking" ? "تمت القراءة، جارٍ البحث…" : "وجّه الكاميرا إلى الباركود"}
          </Text>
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
function Result({ phase, onAgain }: { phase: Phase; onAgain: () => void }) {
  const { colors } = useTheme();
  const motion = useMotion();
  const v = useAnimatedValue(1);
  const pulse = useAnimatedValue(1);
  useEffect(() => {
    if (!motion) return;
    v.setValue(0);
    Animated.timing(v, { toValue: 1, duration: duration.enter, easing: ease.out, useNativeDriver: native }).start();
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
    return <Text style={{ color: colors.muted, fontSize: 14, textAlign: "center" }}>يُقرأ الباركود تلقائياً حين يظهر داخل الإطار.</Text>;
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
  const asked = useRef(false), busy = useRef(false), last = useRef({ code: "", at: 0 }), alive = useRef(true), resume = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => () => { alive.current = false; clearTimeout(resume.current); }, []);
  // Android back closes the scanner first; the window underneath (an invoice form) stays as it was.
  useEffect(() => {
    const sub = BackHandler.addEventListener("hardwareBackPress", () => { onClose(); return true; });
    return () => sub.remove();
  }, [onClose]);
  // The captain asked to scan: the permission prompt opens at once, once.
  useEffect(() => {
    if (!cameraSupported || asked.current || access !== "unknown") return;
    asked.current = true;
    void request().catch(() => {});
  }, [access, request]);
  const feel = useCallback((kind: "success" | "warning") => {
    if (!prefs.haptics || !native) return;
    void Haptics.notificationAsync(kind === "success" ? Haptics.NotificationFeedbackType.Success : Haptics.NotificationFeedbackType.Warning).catch(() => {});
  }, [prefs.haptics]);
  const look = useCallback(async (raw: string) => {
    const code = normalizeBarcode(raw);
    if (busy.current || !code) return;
    // The camera keeps seeing the same pack: the same code within 2.5 s is one read.
    if (code === last.current.code && Date.now() - last.current.at < 2500) return;
    busy.current = true;
    last.current = { code, at: Date.now() };
    clearTimeout(resume.current);
    setPhase({ kind: "looking", code });
    try {
      const outcome = await onCode(code);
      if (!alive.current) return;
      if (outcome.kind === "close") return;
      feel(outcome.kind === "added" ? "success" : "warning");
      setPhase({ ...outcome, code });
      if (outcome.kind === "added") resume.current = setTimeout(() => { if (alive.current) setPhase({ kind: "scanning" }); }, 1600);
    } catch (e) {
      if (!alive.current) return;
      feel("warning");
      setPhase({ kind: "failed", code, message: e instanceof Error ? e.message : "تحقق من الاتصال ثم أعد المحاولة." });
    } finally {
      busy.current = false;
      last.current = { code, at: Date.now() };
    }
  }, [onCode, feel]);
  const submitTyped = () => {
    if (!validBarcode(typed)) {
      setTypedError("اكتب الرقم كما هو تحت الباركود: من 4 إلى 64 رقماً أو حرفاً لاتينياً.");
      return;
    }
    setTypedError("");
    last.current = { code: "", at: 0 };
    void look(typed);
  };
  const again = () => {
    if (phase.kind === "failed") {
      last.current = { code: "", at: 0 };
      void look(phase.code);
      return;
    }
    last.current = { code: "", at: 0 };
    setPhase({ kind: "scanning" });
  };
  const live = cameraSupported && access === "granted" && !failed;
  return (
    <Sheet title={title} onClose={onClose}>
      <View testID="barcode-scanner" style={{ gap: 14 }}>
        {hint ? <Text style={{ color: colors.muted, fontSize: 14 }}>{hint}</Text> : null}
        {live ? (
          <Viewfinder key={mount} phase={phase} torch={torch} onTorch={() => setTorch((t) => !t)} onCode={(c) => void look(c)} onError={() => setFailed(true)} />
        ) : (
          <CameraNotice access={access} failed={failed} onAllow={() => void request().catch(() => {})}
            onRetry={() => { setFailed(false); setMount((n) => n + 1); }} />
        )}
        {live || phase.kind !== "scanning" ? <Result phase={phase} onAgain={again} /> : null}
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
