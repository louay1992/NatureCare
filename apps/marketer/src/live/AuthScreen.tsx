import { authSubtitle, sharedSalesWeb } from "./salesPlatform";
import React, { useEffect, useRef, useState } from "react";
import { AccessibilityInfo, Platform, StyleSheet, View, type TextInput } from "react-native";
import Animated, { FadeIn, ReduceMotion, cancelAnimation, useAnimatedStyle, useSharedValue, withRepeat, withSequence } from "react-native-reanimated";
import { CheckCircle2, CloudOff, Hourglass, LockKeyhole, PauseCircle, Smartphone, UserPlus, UsersRound, XCircle, type LucideIcon } from "lucide-react-native";
import { WebForm, WebFormSubmit } from "@naturecare/ui";
import { useNotify } from "../design/Feedback";
import { shakesFields } from "./authErrors";
import { Banner, Button, Field, Txt } from "../design/kit";
import { font, space } from "../design/tokens";
import { usePalette } from "../design/Theme";
import { localPhone, phoneProblem } from "./model";
import { SyrianMobileField } from "./SyrianMobileField";
import { service } from "./api";
import { timing, useReducedMotionSetting } from "../design/motion";
import { AuthAction } from "./AuthAction";
import { AuthFrame, AuthLink } from "./AuthFrame";
import { GOOGLE_ROUND_TRIP, GoogleAuthButton, GoogleSignup } from "./GoogleSignup";
import { googleLeavesPage } from "./google";
import { refreshFailed, refreshResult } from "./authStatus";
import { visibleProblems } from "./authDrafts";
import { InstallEntry } from "./web/InstallInvite";
import { supervisorApp } from "./variant";
export { refreshResult } from "./authStatus";

/** A message for the sign-in page that does not come from her last attempt (a session that ended, Google's return). */
export type AuthNotice = { tone: "info" | "warning" | "danger" | "success"; message: string };

export function AuthScreen({
  busy,
  error,
  notice,
  environment,
  onLogin,
  smart, known, onSwitch, onHelp,
  onRegister,
  onForgot,
  onGoogle,
  googleOpening = false,
  googlePending = false,
  phone: heldPhone,
  password: heldPassword,
  onPhone,
  onPassword,
}: {
  busy: boolean;
  error: string;
  googleOpening?: boolean;
  googlePending?: boolean;
  notice?: AuthNotice | null;
  environment?: string;
  onLogin: (phone: string, password: string) => void;
  smart?: boolean; known?: boolean; onSwitch?: () => void; onHelp?: () => void;
  onRegister?: () => void;
  /** «نسيتِ كلمة المرور؟»: the reset journey (a code to her phone, then a new password). */
  onForgot?: () => void;
  onGoogle?: () => void;
  /** Held by AuthPages so a turn to sign-up and back keeps what she typed (authDrafts.ts); the phone is shared with
   *  sign-up. Without them the screen keeps its own values, which are lost when it unmounts. */
  phone?: string;
  password?: string;
  onPhone?: (phone: string) => void;
  onPassword?: (password: string) => void;
}) {
  const [ownPhone, setOwnPhone] = useState("");
  const [ownPassword, setOwnPassword] = useState("");
  const phone = heldPhone ?? ownPhone;
  const password = heldPassword ?? ownPassword;
  const setPhone = onPhone ?? setOwnPhone;
  const setPassword = onPassword ?? setOwnPassword;
  const [attempt, setAttempt] = useState<{ phone: string; password: string }>();
  const [touched, setTouched] = useState(false);
  // The phone speaks once she has left it with something typed, never while she types (SA-11).
  const [phoneLeft, setPhoneLeft] = useState(false);
  const passwordInput = useRef<React.ComponentRef<typeof TextInput>>(null);
  const notify = useNotify();
  // Wrong details (owner, 7 December 2026): both fields shake together, once per refused attempt, with an error haptic
  // and the error border on both until she changes either. A connection problem or the attempt limit does not shake:
  // it is not what she typed. Reduced motion keeps the border, the message and the haptic, without the movement.
  const offset = useSharedValue(0);
  const shake = useAnimatedStyle(() => ({ transform: [{ translateX: offset.get() }] }));
  useEffect(() => {
    if (!shakesFields(error)) return;
    notify(false);
    offset.set(withSequence(ReduceMotion.System, timing(10, 55), timing(-9, 70), timing(7, 70), timing(-5, 70), timing(2, 60), timing(0, 80)));
  }, [error, offset, notify]);
  // The refusal is read out on iOS too: VoiceOver ignores the banner's live region (Android-only), so the words
  // themselves are announced once per refused attempt.
  useEffect(() => {
    if (error && Platform.OS === "ios") AccessibilityInfo.announceForAccessibility(error);
  }, [error]);
  const phoneError = visibleProblems({ phone: phoneProblem(phone, { allowLegacyPrefix: true }) }, { phone }, phoneLeft ? ["phone"] : [], touched).phone ?? "";
  const passwordError = touched && !password ? "أدخلي كلمة المرور." : "";
  const current = !!error && attempt?.phone === phone && attempt?.password === password;
  const refused = current && shakesFields(error);
  const submit = () => {
    setTouched(true);
    if (busy || phoneProblem(phone, { allowLegacyPrefix: true }) || (!smart && !password)) return;
    setAttempt({ phone, password });
    onLogin(localPhone(phone), password);
  };
  return (
    <AuthFrame publicAuth title="تسجيل الدخول" lead={smart ? "أدخلي رقم موبايلكِ المسجّل عندنا لنكمّل" : known ? "تأكّدنا من رقمكِ. أدخلي كلمة مروركِ لنكمّل." : "أهلًا بعودتكِ"} subtitle={authSubtitle}>
      {!!environment && <Banner tone="warning" message={environment} />}
      {!!notice && <View testID="auth-notice"><Banner tone={notice.tone} message={notice.message} /></View>}
      <WebForm onSubmit={submit}>
        <WebFormSubmit fallback={submit}>{(send) => <>
          {/* The gap leaves room for the focus glow around each box and keeps the next label clear of it. */}
          <Animated.View style={[{ gap: space.lg + space.xs }, shake]} testID="sign-in-fields">
            <SyrianMobileField
              allowLegacyPrefix
              label="رقم الموبايل"
              icon={Smartphone}
              glow
              invalid={refused}
              ltr
              value={phone}
              onChangeText={setPhone} editable={!known && !busy}
              error={phoneError}
              keyboardType="phone-pad"
              autoComplete="username"
              textContentType="username"
              importantForAutofill="yes"
              placeholder="09xx xxx xxx"
              returnKeyType={smart ? "go" : "next"}
              submitBehavior="submit"
              onSubmitEditing={() => smart ? send() : passwordInput.current?.focus()}
              onBlur={() => setPhoneLeft(true)}
            />
            {!smart && <Field
              label="كلمة المرور"
              icon={LockKeyhole}
              glow
              invalid={refused}
              inputRef={passwordInput}
              password
              value={password}
              onChangeText={setPassword}
              error={passwordError}
              autoComplete="current-password"
              textContentType="password"
              importantForAutofill="yes"
              returnKeyType="go"
              onSubmitEditing={send}
            />}
          </Animated.View>
          {current && <Banner tone="danger" message={error} />}
          <View style={{ gap: space.sm, marginTop: space.sm }}>
            {smart ? <AuthAction loading={busy && !googleOpening} label="متابعة" busyLabel="جارٍ إرسال الرمز…" onPress={send} testID="transition-start" />
              : <AuthAction loading={busy && !googleOpening} onPress={send} />}
            {onSwitch && <AuthLink publicAuth title={smart ? "عندي كلمة مرور" : known ? "تغيير الرقم" : "أول مرة بالتطبيق الجديد؟"} disabled={busy} onPress={onSwitch} />}
            {googlePending && <View aria-hidden pointerEvents="none" style={{ opacity: 0, gap: space.sm }}>
              <GoogleAuthButton title="الدخول بحساب Google المربوط" disabled onPress={() => {}} />
              {googleLeavesPage && <Txt kind="caption" tone="soft" style={styles.center}>{GOOGLE_ROUND_TRIP}</Txt>}
            </View>}
            {onGoogle && <GoogleAuthButton title="الدخول بحساب Google المربوط" disabled={busy} loading={googleOpening} onPress={onGoogle}
              loadingLabel={googleLeavesPage ? "جارٍ فتح صفحة Google…" : "جارٍ الدخول بحساب Google…"} />}
            {onGoogle && googleLeavesPage && <Txt kind="caption" tone="soft" style={styles.center}>{GOOGLE_ROUND_TRIP}</Txt>}
            {onHelp && <AuthLink publicAuth title="تغيّر رقمي أو أحتاج مساعدة" disabled={busy} onPress={onHelp} />}
            {onForgot && <AuthLink publicAuth title="نسيتِ كلمة المرور؟" disabled={busy} onPress={onForgot} />}
            {/* Literal titles: the team invitation (marketer-app-links.js) quotes the marketer one word for word. */}
            {onRegister && (supervisorApp
              ? <AuthLink publicAuth wide icon={UserPlus} title="مشرفة جديدة؟ أنشئي حسابًا" disabled={busy} onPress={onRegister} />
              : sharedSalesWeb
                ? <AuthLink publicAuth wide icon={UserPlus} title="إنشاء حساب جديد" disabled={busy} onPress={onRegister} />
                : <AuthLink publicAuth wide icon={UserPlus} title="مسوّقة جديدة؟ أنشئي حسابًا" disabled={busy} onPress={onRegister} />)}
            {/* The marketer web only, while it is not installed: under the links, so «تسجيل الدخول» stays in the first view. */}
            <InstallEntry auth />
          </View>
        </>}</WebFormSubmit>
      </WebForm>
    </AuthFrame>
  );
}

type Waiting = { title: string; body: string; tone: "info" | "danger" | "warning"; icon: LucideIcon };
const waiting: Record<string, Waiting> = {
  pending: { title: "بانتظار موافقة المشرفة", body: "وصل طلب انضمامك إلى فريقك. عندما تعتمده المشرفة تظهر المنتجات والطلبات هنا مباشرة.", tone: "info", icon: Hourglass },
  approved: { title: "تم اعتماد عضويتك", body: "يمكنك متابعة الدخول إلى فريقك.", tone: "info", icon: CheckCircle2 },
  rejected: { title: "لم تتم الموافقة على الانضمام", body: "تواصلي مع مشرفة الفريق لمعرفة السبب أو لإعادة الطلب.", tone: "danger", icon: XCircle },
  suspended: { title: "العضوية موقوفة", body: "تواصلي مع الإدارة لمعرفة السبب وإعادة التفعيل.", tone: "warning", icon: PauseCircle },
};
const unlinked: Waiting = {
  title: "حسابك غير مرتبط بفريق",
  body: "اطلبي من الإدارة أو من مشرفة الفريق ربط حسابك بفريق المبيعات.",
  tone: "warning",
  icon: UsersRound,
};

/** The state mark: the request's icon in a soft seal, with a ring that breathes while it is checked. */
function WaitingMark({ icon: Icon, busy, tone }: { icon: LucideIcon; busy: boolean; tone: Waiting["tone"] }) {
  const color = usePalette();
  const reduced = useReducedMotionSetting();
  const phase = useSharedValue(0);
  useEffect(() => {
    if (busy && !reduced) phase.set(withRepeat(withSequence(ReduceMotion.System, timing(1, 620), timing(0, 620)), -1));
    else { cancelAnimation(phase); phase.set(timing(0, 200)); }
    return () => cancelAnimation(phase);
  }, [busy, phase, reduced]);
  const ring = useAnimatedStyle(() => ({ opacity: 0.35 + phase.get() * 0.45, transform: [{ scale: 1 + phase.get() * 0.08 }] }));
  const ink = tone === "danger" ? color.danger : tone === "warning" ? color.warning : color.brand;
  return <View style={styles.mark} accessible={false} pointerEvents="none" testID="waiting-mark">
    <Animated.View style={[styles.ring, { borderColor: ink }, ring]} />
    <View style={[styles.seal, { backgroundColor: color.brandSoft, borderColor: color.line }]}>
      <Icon size={30} strokeWidth={1.6} color={ink} aria-hidden />
    </View>
  </View>;
}

export function WaitingScreen({
  name,
  team,
  membership,
  busy,
  error,
  checkedAt,
  failedAt,
  lastGoodAt,
  googleNotice,
  onRefresh,
  onLogout,
  onGoogleContinue,
}: {
  name: string;
  team: string | null;
  membership: string | null;
  busy: boolean;
  error: string;
  checkedAt?: number;
  /** When the last «تحديث الحالة» could not reach the server (the screen stays as it was). */
  failedAt?: number;
  /** When her account was last read successfully (the sign-in counts), told with a failed refresh. */
  lastGoodAt?: number;
  googleNotice?: string;
  onRefresh: () => void;
  onLogout: () => void;
  onGoogleContinue?: () => void;
}) {
  const color = usePalette();
  const w = waiting[membership || ""] || unlinked;
  const result = refreshResult(membership, busy, checkedAt, failedAt, lastGoodAt);
  const failed = !busy && refreshFailed(checkedAt, failedAt);
  return (
    <AuthFrame publicAuth title={w.title} subtitle={name || "حساب المبيعات"} alternate>
      <View style={styles.status}>
        <WaitingMark icon={w.icon} busy={busy} tone={w.tone} />
        {membership === "pending" && (
          <View style={styles.team} accessible accessibilityRole="text">
            <CheckCircle2 size={20} color={color.success} aria-hidden />
            <Txt kind="body" style={{ color: color.success, fontFamily: font.bold, flexShrink: 1 }}>تم إرسال طلب الانضمام</Txt>
          </View>
        )}
        {!!team && (
          <View style={styles.team}>
            {(membership === "pending" || membership === "approved") && <CheckCircle2 size={18} color={color.brand} aria-hidden />}
            <Txt tone="soft" style={{ flexShrink: 1 }}>الفريق: {team}</Txt>
          </View>
        )}
      </View>
      <Banner tone={w.tone} message={w.body} />
      {!!error && !busy && <Banner tone="danger" message={error} />}
      {(membership === "pending" || onGoogleContinue) && (
        <GoogleSignup approved={membership === "approved"} onContinue={onGoogleContinue} notice={googleNotice} />
      )}
      <View style={{ gap: space.xs }}>
        <Button title="تحديث الحالة" loading={busy} onPress={onRefresh} />
        <View accessibilityLiveRegion="polite" role="status" style={styles.result} testID="waiting-result">
          {!!result && <Animated.View key={result} entering={FadeIn.duration(180).reduceMotion(ReduceMotion.System)} style={styles.resultLine}>
            {failed && <CloudOff size={16} strokeWidth={1.8} color={color.warning} aria-hidden />}
            <Txt kind="small" tone={failed ? "warning" : "soft"} style={[styles.center, { flexShrink: 1 }]}>{result}</Txt>
          </Animated.View>}
        </View>
      </View>
      <AuthLink publicAuth title="تسجيل الخروج" disabled={busy} onPress={onLogout} />
    </AuthFrame>
  );
}

/** Signed in, but her account could not be read (no connection right after sign-in, or the server could not answer):
 *  the auth frame with the brand mark, a mark that breathes while «إعادة تحميل الحساب» waits, the reason, the retry
 *  with its own waiting state, what the retry found (a live region), and the way out. */
export function AccountLoadError({ phone, error, busy = false, onRetry, onLogout }: {
  phone?: string;
  error: string;
  busy?: boolean;
  onRetry?: () => void;
  onLogout: () => void;
}) {
  // The screen leaves once her account loads, so a retry it still shows after waiting is one that failed.
  const [tries, setTries] = useState(0);
  const line = busy ? "جارٍ تحميل حسابك…" : tries ? "لم يكتمل التحميل بعد. أعيدي المحاولة بعد قليل." : "";
  return (
    <AuthFrame publicAuth title="تعذّر فتح حسابك الآن" subtitle={phone ? "حساب " + phone : "حساب المبيعات"} alternate>
      <View style={styles.status}>
        <WaitingMark icon={CloudOff} busy={busy} tone="warning" />
      </View>
      <Banner tone="warning" message={error} />
      <Txt kind="small" tone="soft" style={styles.center}>دخولك محفوظ على هذا الجهاز؛ لا حاجة لإدخال كلمة المرور من جديد.</Txt>
      <View style={{ gap: space.xs }}>
        {onRetry && <Button accent title="إعادة تحميل الحساب" loading={busy} onPress={() => { setTries((n) => n + 1); onRetry(); }} />}
        <View accessibilityLiveRegion="polite" role="status" style={styles.result} testID="account-load-result">
          {!!line && <Animated.View key={line} entering={FadeIn.duration(180).reduceMotion(ReduceMotion.System)}>
            <Txt kind="small" tone="soft" style={styles.center}>{line}</Txt>
          </Animated.View>}
        </View>
      </View>
      <AuthLink publicAuth title="تسجيل الخروج" disabled={busy} onPress={onLogout} />
    </AuthFrame>
  );
}

export function ChangePasswordScreen({ name, phone, onDone, onLogout }: { name: string; phone?: string; onDone: () => Promise<void>; onLogout: () => void }) {
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [touched, setTouched] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const saving = useRef(false);
  const confirmInput = useRef<React.ComponentRef<typeof TextInput>>(null);
  const pError = touched && password.length < 8 ? "كلمة المرور 8 أحرف على الأقل." : "";
  const cError = touched && !pError && confirm !== password ? "كلمتا المرور غير متطابقتين." : "";
  async function save() {
    setTouched(true);
    if (password.length < 8 || confirm !== password || saving.current) return;
    saving.current = true;
    setBusy(true);
    setError("");
    try {
      if (!(await service.changePassword(password))) throw Error("لم يتأكد النظام من تغيير كلمة المرور. أعيدي المحاولة.");
      await onDone();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      saving.current = false;
      setBusy(false);
    }
  }
  return (
    <AuthFrame title="اختاري كلمة مرور جديدة" subtitle={name || "حساب المبيعات"} alternate>
      <Banner tone="info" message="دخلتِ بكلمة مؤقتة من الإدارة. اختاري كلمة خاصة بك قبل المتابعة؛ لن تعمل الكلمة المؤقتة بعد ذلك." />
      {/* The browser saves the new password under her phone, the name she signs in with. */}
      <WebForm onSubmit={() => void save()} username={Platform.OS === "web" ? phone ?? "" : undefined}>
        <WebFormSubmit fallback={() => void save()}>{(send) => <>
          <Field label="كلمة المرور الجديدة" password value={password} onChangeText={setPassword} error={pError} autoComplete="new-password" textContentType="newPassword"
            returnKeyType="next" submitBehavior="submit" onSubmitEditing={() => confirmInput.current?.focus()} />
          <Field label="تأكيد كلمة المرور" inputRef={confirmInput} password value={confirm} onChangeText={setConfirm} error={cError} autoComplete="new-password" textContentType="newPassword"
            returnKeyType="go" onSubmitEditing={send} />
          {!!error && <Banner tone="danger" message={error} />}
          <Button accent title="حفظ ومتابعة" loading={busy} onPress={send} />
        </>}</WebFormSubmit>
      </WebForm>
      <AuthLink title="تسجيل الخروج" onPress={onLogout} />
    </AuthFrame>
  );
}

const styles = StyleSheet.create({
  status: { alignItems: "center", gap: space.sm },
  mark: { width: 92, height: 92, alignItems: "center", justifyContent: "center" },
  ring: { position: "absolute", width: 88, height: 88, borderRadius: 44, borderWidth: 1.5 },
  seal: { width: 68, height: 68, borderRadius: 24, borderWidth: 1, alignItems: "center", justifyContent: "center" },
  team: { flexDirection: "row-reverse", alignItems: "center", gap: space.sm },
  result: { minHeight: 22, justifyContent: "center" },
  resultLine: { flexDirection: "row-reverse", alignItems: "center", justifyContent: "center", gap: space.xs },
  center: { textAlign: "center" },
});
