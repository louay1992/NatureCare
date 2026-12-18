import { authSubtitle } from "./salesPlatform";
import React, { useCallback, useEffect, useEffectEvent, useRef, useState } from "react";
import { AccessibilityInfo, AppState, Platform, Pressable, StyleSheet, View } from "react-native";
import Animated, {
  FadeIn, FadeInDown, FadeInUp, FadeOutUp, ReduceMotion, useAnimatedProps, useAnimatedStyle, useSharedValue, withSpring, withTiming, Easing,
} from "react-native-reanimated";
import Svg, { Circle } from "react-native-svg";
import { MessageSquareText, RotateCw, ShieldCheck } from "lucide-react-native";
import { OtpField, maskPhone, otpMessage, resendLabel, sentVia, type OtpFieldHandle, type OtpPhase } from "@naturecare/ui";
import { Banner, Txt } from "../design/kit";
import { usePalette } from "../design/Theme";
import { font, space } from "../design/tokens";
import { useKitHaptics } from "../design/Feedback";
import { KitTheme } from "../design/KitBridge";
import { EASE_OUT, useReducedMotionSetting } from "../design/motion";
import { pressFeedback } from "../design/press";
import { SoundProvider, useSound } from "../sound/SoundProvider";
import { AuthFrame, AuthLink } from "./AuthFrame";
import { AuthAction } from "./AuthAction";
import { SwitchRow } from "./goals/parts";
import { stopListening } from "./otpReceiver";
import { otp, OtpError, type OtpChoice, type OtpRequest, type OtpChallenge, type OtpPurpose } from "./otpService";

/*
 * The code step of the three journeys that need one (owner's request, 9 December 2026): the last step of sign-up, the
 * second step of every sign-in, and the proof before a new password. A face of the sign-in card, like sign-up.
 *
 *   sending → entry (ring, caret, digits) → checking → wrong (red, shake, clear, «بقيت N محاولات») → entry …
 *                                                    → accepted (flip, puzzle, card, «تم التحقق», «متابعة»)
 *   expired or locked → resend (a ring counts the seconds down) → a new code → entry
 *   no connection → the line says so and the same code can be sent again
 *
 * Until an SMS or WhatsApp provider is linked the server answers with a demo code (123456): it arrives as a message
 * that drops in at the top of the card with «تعبئة», as the reel shows the phone's own suggestion.
 */
export type OtpCopy = { title: string; lead: string; done: string; doneLead: string; action: string; busyAction: string };
export const otpCopy: Record<OtpPurpose, OtpCopy> = {
  register: { title: "تأكيد رقم موبايلكِ", lead: "آخر خطوة قبل إنشاء حسابكِ", done: "تم تأكيد رقمكِ", doneLead: "رقمكِ مؤكَّد على هذا الجهاز.",
    action: "إنشاء الحساب", busyAction: "جارٍ إنشاء حسابكِ…" },
  login: { title: "التحقق بخطوتين", lead: "رمز لمرة واحدة يحمي حسابكِ", done: "تم التحقق", doneLead: "دخولكِ مؤكَّد على هذا الجهاز.",
    action: "متابعة إلى التطبيق", busyAction: "جارٍ فتح حسابكِ…" },
  transition: { title: "تأكيد رقم موبايلكِ", lead: "نتأكد من رقمكِ لنكمّل", done: "تم تأكيد رقمكِ", doneLead: "تابعي إلى الخطوة التالية.",
    action: "متابعة", busyAction: "جارٍ المتابعة…" },
  reset: { title: "استعادة الدخول", lead: "نتأكد أن الرقم لكِ قبل كلمة المرور الجديدة", done: "تم التحقق", doneLead: "اختاري الآن كلمة مرور جديدة.",
    action: "اختيار كلمة المرور", busyAction: "جارٍ المتابعة…" },
};

export function OtpScreen(props: OtpScreenProps) {
  // The sign-in pages have no account yet, so no saved sound level: the app's defaults play (every sound, «زمرّد»).
  return <SoundProvider level="full" style="zumurrud"><KitTheme><OtpStep {...props} /></KitTheme></SoundProvider>;
}

type OtpScreenProps = {
  purpose: OtpPurpose;
  /** The phone she typed (sign-up, reset); sign-in uses her account's. */
  phone?: string;
  /** A code the page before already asked for (sign-up and reset check the phone there); otherwise sent on arrival. */
  initial?: OtpRequest | null;
  /** The code was accepted: `ticket` for sign-up and reset; `remember` when she asked to skip the code on this device
   *  next time (sign-in only). Return to stay on the card (busy) until the next step ends. */
  onContinue: (result: { ticket?: string; remember?: boolean }) => void;
  continueBusy?: boolean;
  /** A problem of the step after the code (the account could not be created): shown under «متابعة». */
  continueError?: string;
  backLabel: string;
  onBack: () => void;
  subtitle?: string;
};

function OtpStep({ purpose, phone, initial, onContinue, continueBusy = false, continueError, backLabel, onBack, subtitle = authSubtitle }: OtpScreenProps) {
  const color = usePalette();
  const copy = otpCopy[purpose];
  const sound = useSound();
  const haptic = useKitHaptics();
  const reduced = useReducedMotionSetting();
  const field = useRef<OtpFieldHandle>(null);
  const issued = initial && "challenge" in initial ? initial : null;
  const [choice, setChoice] = useState<OtpChoice | null>(initial && "choose" in initial ? initial : null);
  const [challenge, setChallenge] = useState<OtpChallenge | null>(issued);
  const pending = useRef(false);
  const checking = useRef(false);
  const [sending, setSending] = useState(!initial);
  const [sendError, setSendError] = useState("");
  const [code, setCode] = useState("");
  const [phase, setPhase] = useState<OtpPhase>("entry");
  const [failure, setFailure] = useState(0);
  const [line, setLine] = useState<{ tone: "soft" | "danger" | "success"; text: string }>({ tone: "soft", text: "" });
  const [blocked, setBlocked] = useState(false);
  const [ticket, setTicket] = useState<string | undefined>();
  const [solved, setSolved] = useState(false);
  // «تذكّري هذا الجهاز» (owner, 9 December 2026): offered after the code, off unless she turns it on.
  const [remember, setRemember] = useState(false);
  const [message, setMessage] = useState<string | null>(issued?.demo_code ?? null);
  const [until, setUntil] = useState(() => (issued ? Date.now() + issued.resend_in * 1000 : 0));
  const [now, setNow] = useState(() => Date.now());
  const alive = useRef(true);
  useEffect(() => {
    alive.current = true;
    return () => { alive.current = false; stopListening(); };
  }, []);

  const arrived = useCallback((c: OtpRequest) => {
    if ("choose" in c) { setChoice(c); return; }
    setChoice(null);
    setChallenge(c);
    setUntil(Date.now() + c.resend_in * 1000);
    setMessage(c.demo_code ?? null);
    setBlocked(false);
  }, []);
  const send = async (via?: "sms" | "whatsapp") => {
    if (pending.current) return;
    pending.current = true;
    setSending(true); setSendError("");
    try {
      const result = await (choice && via ? choice.choose(via) : otp.start(purpose, phone));
      if (alive.current) arrived(result);
      else if ("capture" in result) result.capture?.cancel();
    } catch (e) {
      if (alive.current) setSendError((e as Error).message);
    } finally {
      pending.current = false;
      if (alive.current) setSending(false);
    }
  };
  const initialSend = useEffectEvent(() => { if (!initial) void send(); });
  useEffect(() => {
    // Defer to the committed mount. A discarded StrictMode mount must not send a second code.
    let live = true;
    void Promise.resolve().then(() => { if (live) initialSend(); });
    return () => { live = false; };
  }, []);

  // The resend countdown: a second-by-second tick only while it counts, refreshed when she comes back to the app.
  const left = Math.max(0, Math.ceil((until - now) / 1000));
  useEffect(() => {
    if (!until || left <= 0) return;
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, [until, left]);
  useEffect(() => {
    const sub = AppState.addEventListener("change", (state) => { if (state === "active") setNow(Date.now()); });
    return () => sub.remove();
  }, []);

  const verify = async (value: string) => {
    if (!challenge || phase !== "entry" || checking.current || pending.current || blocked) return;
    checking.current = true;
    challenge.capture?.cancel();
    setPhase("checking");
    setLine({ tone: "soft", text: "جارٍ التحقق من الرمز…" });
    setMessage(null);
    try {
      const result = await otp.verify(challenge.challenge, value);
      if (!alive.current) return;
      setTicket(result.ticket);
      setLine({ tone: "success", text: "" });
      setPhase("solved");
    } catch (e) {
      if (!alive.current) return;
      const problem = e instanceof OtpError ? e : new OtpError(otpMessage("connection"), "connection", undefined, undefined, true);
      // A lost connection keeps what she typed: the same code can be checked again.
      if (problem.connection) {
        setPhase("entry");
        setLine({ tone: "danger", text: otpMessage("connection") });
        haptic("warning");
        return;
      }
      const text = problem.code === "mismatch" ? otpMessage("mismatch", problem.left) : problem.code === "expired" || problem.code === "locked" ? otpMessage(problem.code) : problem.message;
      setLine({ tone: "danger", text });
      if (problem.code === "expired" || problem.code === "locked") { setBlocked(true); setUntil(0); }
      setPhase("error");
      setFailure((n) => n + 1);
    } finally { checking.current = false; }
  };
  const receive = useEffectEvent((value: string) => {
    if (!alive.current || code || blocked || sending || phase !== "entry" || checking.current) return;
    setCode(value);
    void verify(value);
  });
  useEffect(() => {
    if (!sending && challenge?.capture) challenge.capture.attach(value => receive(value));
  }, [challenge, sending]);
  // The refusal is read out on iOS too (VoiceOver ignores the live region there).
  useEffect(() => {
    if (line.text && line.tone === "danger" && Platform.OS === "ios") AccessibilityInfo.announceForAccessibility(line.text);
  }, [line]);

  const resend = async (channel?: "sms") => {
    if (!challenge || left > 0 || sending || pending.current || checking.current || phase === "solved") return;
    pending.current = true;
    challenge.capture?.cancel();
    sound("tap");
    setSending(true);
    try {
      const c = await otp.resend(challenge.challenge, channel, challenge.delivery);
      if (!alive.current) { c.capture?.cancel(); return; }
      arrived(c);
      setCode(""); setPhase("entry");
      setLine({ tone: "soft", text: c.channel === "owner_test" ? "أدخلي رمز الاختبار نفسه." : c.demo_code ? "أرسلنا رمزًا جديدًا." : `أرسلنا رمزًا جديدًا ${sentVia(c.channel)}.` });
      setTimeout(() => field.current?.focus(), 50);
    } catch (e) {
      if (!alive.current) return;
      const problem = e as OtpError;
      if (problem.code === "wait" && problem.resendIn) setUntil(Date.now() + problem.resendIn * 1000);
      setLine({ tone: "danger", text: problem.code === "wait" || problem.code === "limit" ? otpMessage(problem.code) : problem.message });
    } finally {
      pending.current = false;
      if (alive.current) setSending(false);
    }
  };

  const fill = () => {
    if (!message || phase !== "entry") return;
    sound("tap");
    setMessage(null);
    setCode("");
    // The digits land one after another, as a filled code does.
    const digits = message.split("");
    digits.forEach((_, i) => setTimeout(() => {
      if (!alive.current) return;
      const next = digits.slice(0, i + 1).join("");
      setCode(next);
      sound("otp_digit", { index: i });
      if (i === digits.length - 1) void verify(next);
    }, reduced ? 0 : 60 + i * 70));
  };

  if (choice) return (
    <AuthFrame publicAuth swapTitle title="كيف تحبّين استلام الرمز؟" lead="اختاري طريقة واحدة لإرسال رمز التحقق." subtitle={subtitle} alternate mark={<Seal solved={false} />}>
      <View style={styles.body} testID="otp-delivery">
        <Txt kind="small" tone="soft" style={styles.center}>يمكن تعبئة الرمز تلقائياً من رسالة SMS على الأجهزة الداعمة.</Txt>
        <AuthAction loading={sending} busyLabel="جارٍ طلب الرمز…" label="رسالة نصية SMS" testID="otp-sms" onPress={() => void send("sms")} />
        <AuthLink publicAuth wide disabled={sending} title="واتساب" onPress={() => void send("whatsapp")} />
        {!!sendError && <Banner tone="warning" message={sendError} />}
        <AuthLink publicAuth disabled={sending} title={backLabel} onPress={onBack} />
      </View>
    </AuthFrame>
  );
  const masked = maskPhone(challenge?.phone ?? phone ?? "");
  const via = challenge ? sentVia(challenge.channel, challenge.demo_code) : "";
  const testing = challenge?.channel === "owner_test";
  const title = testing ? (solved ? "تم التحقق للاختبار" : "رمز الاختبار المؤقت") : solved ? copy.done : copy.title;
  const lead = testing ? "جهاز اعتمده المالك مؤقتاً" : solved ? copy.doneLead : copy.lead;
  return (
    <AuthFrame publicAuth swapTitle title={title} lead={lead} subtitle={subtitle} alternate
      mark={<Seal solved={solved} />}>
      {!!message && phase === "entry" && <DemoMessage code={message} onFill={fill} onClose={() => setMessage(null)} />}
      <View style={styles.body} testID="otp-screen">
        <Animated.View key={solved ? "done" : "ask"} entering={FadeIn.duration(220).reduceMotion(ReduceMotion.System)}>
          <Txt kind="small" tone="soft" style={styles.center}>
            {solved ? "يمكنكِ المتابعة الآن." : sending && !challenge ? "جارٍ طلب الرمز…" : testing ? "أدخلي رمز المالك من 6 أرقام. لن تصلكِ رسالة من راسل." : (
              <>أدخلي الرمز المكوّن من 6 أرقام المرسل {via ? via + " " : ""}إلى <Txt kind="small" style={[styles.phone, { color: color.ink }]}>{masked ? `\u2066${masked}\u2069` : "رقمكِ"}</Txt></>
            )}
          </Txt>
        </Animated.View>
        <OtpField externalReceiver ref={field} value={code} onChange={(v) => { if (v) challenge?.capture?.cancel(); setCode(v); if (line.tone === "danger" || line.text.startsWith("أرسلنا رمزًا جديدًا")) setLine({ tone: "soft", text: "" }); }}
          onComplete={(v) => void verify(v)} phase={phase} failure={failure}
          onCleared={() => { setCode(""); setPhase("entry"); }}
          onSolved={() => { setSolved(true); AccessibilityInfo.announceForAccessibility(copy.done); }}
          disabled={!challenge || blocked || sending} waiting={sending && !challenge} autoFocus={Platform.OS !== "web"} label={testing ? "رمز الاختبار المكوّن من 6 أرقام" : `رمز التحقق المكوّن من 6 أرقام، المرسل إلى ${masked}`}
          sound={sound} haptic={haptic} testID="otp-field" />
        <View accessibilityLiveRegion="polite" role="status" style={styles.line} testID="otp-line">
          {!!line.text && <Animated.View key={line.text} entering={FadeIn.duration(160).reduceMotion(ReduceMotion.System)}>
            <Txt kind="small" tone={line.tone === "danger" ? "danger" : "soft"} style={styles.center}>{line.text}</Txt>
          </Animated.View>}
        </View>
        {!!sendError && !challenge && <Banner tone="warning" message={sendError} action={{ title: "إعادة الإرسال", onPress: () => void send() }} />}
        {solved ? (
          <Animated.View entering={(reduced ? FadeIn : FadeInUp).duration(260).reduceMotion(ReduceMotion.Never)} style={{ gap: space.sm }}>
            {purpose === "login" && !testing && (
              <SwitchRow title="تذكّري هذا الجهاز" detail="لن نطلب الرمز عند الدخول من هذا الجهاز لمدة 30 يومًا." value={remember}
                onChange={setRemember} busy={continueBusy} testID="otp-remember" />
            )}
            <AuthAction loading={continueBusy} onPress={() => onContinue({ ticket, remember: !testing && purpose === "login" && remember })} label={copy.action} busyLabel={copy.busyAction} testID="otp-continue" />
            {!!continueError && <Banner tone="danger" message={continueError} />}
          </Animated.View>
        ) : challenge && (
          <Resend left={left} total={challenge.resend_in} busy={sending || phase === "checking" || phase === "solved"} urgent={blocked} onPress={() => void resend()} />
        )}
        {!solved && challenge?.channel === "whatsapp" && !challenge.demo_code && left <= 0 && !sending && (
          // WhatsApp missed her: the next code can come by SMS.
          <Animated.View entering={FadeIn.duration(200).reduceMotion(ReduceMotion.Never)}>
            <AuthLink publicAuth title="أرسليه برسالة SMS" onPress={() => void resend("sms")} />
          </Animated.View>
        )}
        {!(solved && continueBusy) && <AuthLink publicAuth title={backLabel} onPress={onBack} disabled={continueBusy || phase === "checking"} />}
      </View>
    </AuthFrame>
  );
}

/**
 * The card's medallion: a shield that turns from the brand green to the success green once the code is accepted, with
 * a small pop (a spring of 500 ms, damping 0.7) as «تم التحقق» arrives. Reduced motion keeps the colour, not the pop.
 */
function Seal({ solved }: { solved: boolean }) {
  const color = usePalette();
  const reduced = useReducedMotionSetting();
  const done = useSharedValue(solved ? 1 : 0);
  const pop = useSharedValue(1);
  useEffect(() => {
    done.set(withTiming(solved ? 1 : 0, { duration: 240, easing: EASE_OUT, reduceMotion: ReduceMotion.Never }));
    if (solved && !reduced) { pop.set(0.86); pop.set(withSpring(1, { duration: 500, dampingRatio: 0.7, reduceMotion: ReduceMotion.Never })); }
  }, [solved, reduced, done, pop]);
  const box = useAnimatedStyle(() => ({ transform: [{ scale: pop.get() }] }));
  const ask = useAnimatedStyle(() => ({ opacity: 1 - done.get() }));
  const ok = useAnimatedStyle(() => ({ opacity: done.get() }));
  return <Animated.View style={box} accessible accessibilityRole="image" accessibilityLabel={solved ? "تم التحقق" : "رمز التحقق"} testID="otp-seal">
    <Animated.View style={ask}><ShieldCheck size={32} color={color.brand} strokeWidth={1.8} aria-hidden /></Animated.View>
    <Animated.View style={[StyleSheet.absoluteFill, ok]}><ShieldCheck size={32} color={color.success} strokeWidth={1.8} aria-hidden /></Animated.View>
  </Animated.View>;
}

const AnimatedCircle = Animated.createAnimatedComponent(Circle);

/** «إعادة الإرسال بعد 0:29» with a ring that empties as the seconds pass; then the action itself. */
function Resend({ left, total, busy, urgent, onPress }: { left: number; total: number; busy: boolean; urgent: boolean; onPress: () => void }) {
  const color = usePalette();
  const reduced = useReducedMotionSetting();
  const r = 8, c = 2 * Math.PI * r;
  const progress = useSharedValue(total ? left / total : 0);
  useEffect(() => {
    progress.set(withTiming(total ? Math.max(0, left - 1) / total : 0, { duration: left > 0 ? 1000 : 200, easing: Easing.linear, reduceMotion: ReduceMotion.System }));
  }, [left, total, progress]);
  const ring = useAnimatedProps(() => ({ strokeDashoffset: c * (1 - progress.get()) }));
  const ready = left <= 0;
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={resendLabel(left)} accessibilityState={{ disabled: !ready || busy, busy }} disabled={!ready || busy}
      onPress={onPress} testID="otp-resend"
      style={({ pressed }) => [styles.resend, { borderColor: ready ? color.brand : color.line, backgroundColor: ready && urgent ? color.brandSoft : "rgba(255,255,255,0.6)" },
        pressFeedback(pressed, { reduced, opacity: 0.7 })]}>
      {ready ? <RotateCw size={16} color={color.brand} aria-hidden /> : (
        <Svg width={20} height={20} viewBox="0 0 20 20" aria-hidden>
          <Circle cx={10} cy={10} r={r} stroke={color.line} strokeWidth={2} fill="none" />
          <AnimatedCircle cx={10} cy={10} r={r} stroke={color.brand} strokeWidth={2} fill="none" strokeDasharray={`${c} ${c}`} animatedProps={ring}
            strokeLinecap="round" transform="rotate(-90 10 10)" />
        </Svg>
      )}
      <Txt kind="small" style={{ color: ready ? color.brand : color.inkSoft, fontFamily: ready ? font.bold : font.regular }}>{busy ? "جارٍ الإرسال…" : resendLabel(left)}</Txt>
    </Pressable>
  );
}

/** The demo code, until a provider is linked: a message that drops in at the top of the card, with «تعبئة». */
function DemoMessage({ code, onFill, onClose }: { code: string; onFill: () => void; onClose: () => void }) {
  const color = usePalette();
  const reduced = useReducedMotionSetting();
  useEffect(() => {
    const id = setTimeout(onClose, 12000);
    return () => clearTimeout(id);
  }, [onClose]);
  return (
    // Like the phone's own message, it drops in from the top edge and leaves the way it came; reduced motion fades it.
    <Animated.View entering={reduced ? FadeIn.duration(200).reduceMotion(ReduceMotion.Never) : FadeInDown.springify().damping(16).reduceMotion(ReduceMotion.Never)}
      exiting={reduced ? undefined : FadeOutUp.duration(180).reduceMotion(ReduceMotion.Never)}
      style={[styles.message, { backgroundColor: color.surface, borderColor: color.line }]} testID="otp-demo-message" accessibilityLiveRegion="polite">
      <View style={[styles.messageIcon, { backgroundColor: color.success }]}><MessageSquareText size={18} color={color.onBrand} aria-hidden /></View>
      <View style={{ flex: 1, minWidth: 0 }}>
        <Txt kind="caption" tone="soft">رسالة تجريبية · الآن</Txt>
        <Txt kind="small" style={{ color: color.ink }}>
          <Txt kind="small" style={{ fontFamily: font.bold, color: color.ink, writingDirection: "ltr" }}>{code}</Txt> رمز التحقق في NatureCare. لا تشاركيه.
        </Txt>
      </View>
      <Pressable accessibilityRole="button" accessibilityLabel="تعبئة الرمز" onPress={onFill} testID="otp-fill" hitSlop={8}
        style={({ pressed }) => [styles.fill, { backgroundColor: color.brand }, pressFeedback(pressed, { reduced, opacity: 0.75 })]}>
        <Txt kind="small" style={{ color: color.onBrand, fontFamily: font.bold }}>تعبئة</Txt>
      </Pressable>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  body: { gap: space.md },
  center: { textAlign: "center" },
  phone: { fontFamily: font.bold, writingDirection: "ltr" },
  line: { minHeight: 22, justifyContent: "center" },
  resend: { alignSelf: "center", flexDirection: "row-reverse", alignItems: "center", gap: space.sm, minHeight: 44, paddingHorizontal: space.lg,
    borderRadius: 999, borderWidth: 1 },
  message: { position: "absolute", top: space.sm, left: space.sm, right: space.sm, zIndex: 5, flexDirection: "row-reverse", alignItems: "center", gap: space.sm,
    padding: space.sm, paddingHorizontal: space.md, borderRadius: 18, borderWidth: 1, boxShadow: "0 10px 24px rgba(8,52,29,0.18)" },
  messageIcon: { width: 34, height: 34, borderRadius: 10, alignItems: "center", justifyContent: "center" },
  fill: { minHeight: 36, minWidth: 64, paddingHorizontal: space.md, borderRadius: 999, alignItems: "center", justifyContent: "center" },
});
