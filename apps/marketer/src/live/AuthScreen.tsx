import React, { useEffect, useRef, useState } from "react";
import { Platform, StyleSheet, View, type TextInput } from "react-native";
import Animated, { FadeIn, ReduceMotion, cancelAnimation, useAnimatedStyle, useReducedMotion, useSharedValue, withRepeat, withSequence } from "react-native-reanimated";
import { CheckCircle2, Hourglass, LockKeyhole, PauseCircle, Smartphone, UsersRound, XCircle, type LucideIcon } from "lucide-react-native";
import { WebForm, WebFormSubmit } from "@naturecare/ui";
import { Banner, Button, Field, Txt } from "../design/kit";
import { space } from "../design/tokens";
import { usePalette } from "../design/Theme";
import { localPhone, phoneProblem } from "./model";
import { service } from "./api";
import { timing } from "../design/motion";
import { AuthAction } from "./AuthAction";
import { AuthFrame, AuthLink } from "./AuthFrame";
import { GOOGLE_ROUND_TRIP, GoogleAuthButton, GoogleSignup } from "./GoogleSignup";
import { googleLeavesPage } from "./google";
import { programmeTime } from "./storefront/pointsHistory";

/** A message for the sign-in page that does not come from her last attempt (a session that ended, Google's return). */
export type AuthNotice = { tone: "info" | "warning" | "danger" | "success"; message: string };

export function AuthScreen({
  busy,
  error,
  notice,
  environment,
  onLogin,
  onRegister,
  onGoogle,
  googleOpening = false,
}: {
  busy: boolean;
  error: string;
  googleOpening?: boolean;
  notice?: AuthNotice | null;
  environment?: string;
  onLogin: (phone: string, password: string) => void;
  onRegister?: () => void;
  onGoogle?: () => void;
}) {
  const [phone, setPhone] = useState("");
  const [password, setPassword] = useState("");
  const [attempt, setAttempt] = useState<{ phone: string; password: string }>();
  const [touched, setTouched] = useState(false);
  const [help, setHelp] = useState(false);
  const passwordInput = useRef<React.ComponentRef<typeof TextInput>>(null);
  const offset = useSharedValue(0);
  const shake = useAnimatedStyle(() => ({ transform: [{ translateX: offset.get() }] }));
  useEffect(() => {
    if (error !== "رقم الموبايل أو كلمة المرور غير صحيحة.") return;
    offset.set(withSequence(ReduceMotion.System, timing(5, 65), timing(-4, 85), timing(0, 120)));
  }, [error, offset]);
  const phoneError = touched ? phoneProblem(phone) : "";
  const passwordError = touched && !password ? "أدخلي كلمة المرور." : "";
  const submit = () => {
    setTouched(true);
    if (busy || phoneProblem(phone) || !password) return;
    setAttempt({ phone, password });
    onLogin(localPhone(phone), password);
  };
  return (
    <AuthFrame publicAuth title="تسجيل الدخول" subtitle="تطبيق المسوّقات">
      {!!environment && <Banner tone="warning" message={environment} />}
      {!!notice && <View testID="auth-notice"><Banner tone={notice.tone} message={notice.message} /></View>}
      <Txt kind="small" tone="soft">أهلاً بعودتك. تابعي طلباتك وأرباحك من مكان واحد.</Txt>
      <WebForm onSubmit={submit}>
        <WebFormSubmit fallback={submit}>{(send) => <>
          <View style={{ gap: space.lg }}>
            <Field
              label="رقم الموبايل"
              icon={Smartphone}
              ltr
              value={phone}
              onChangeText={setPhone}
              error={phoneError}
              keyboardType="phone-pad"
              autoComplete="username"
              textContentType="username"
              importantForAutofill="yes"
              placeholder="09xx xxx xxx"
              returnKeyType="next"
              submitBehavior="submit"
              onSubmitEditing={() => passwordInput.current?.focus()}
            />
            <Animated.View style={shake}>
              <Field
                label="كلمة المرور"
                icon={LockKeyhole}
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
              />
            </Animated.View>
          </View>
          {!!error && attempt?.phone === phone && attempt?.password === password && <Banner tone="danger" message={error} />}
          <View style={{ gap: space.xs, marginTop: space.lg }}>
            <AuthAction loading={busy && !googleOpening} onPress={send} />
            {onGoogle && <GoogleAuthButton title="الدخول بحساب Google المربوط" disabled={busy} loading={googleOpening} onPress={onGoogle}
              loadingLabel={googleLeavesPage ? "جارٍ فتح صفحة Google…" : "جارٍ الدخول بحساب Google…"} />}
            {onGoogle && googleLeavesPage && <Txt kind="caption" tone="soft" style={styles.center}>{GOOGLE_ROUND_TRIP}</Txt>}
            <AuthLink publicAuth title="نسيتِ كلمة المرور؟" expanded={help} onPress={() => setHelp((v) => !v)} />
            {help && <Banner tone="info" message="لاستعادة الدخول، اطلبي من مشرفة فريقك أو الإدارة إعادة تعيين كلمة المرور." />}
            {onRegister && <AuthLink publicAuth title="مسوّقة جديدة؟ أنشئي حساباً" disabled={busy} onPress={onRegister} />}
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

/** What the last «تحديث الحالة» found, read out once it answers (a live region). */
export function refreshResult(membership: string | null, refreshing: boolean, checkedAt?: number) {
  if (refreshing) return "جارٍ التحقق من حالة طلبك…";
  if (!checkedAt) return "";
  const time = programmeTime(new Date(checkedAt).toISOString());
  if (membership === "pending") return `لا يزال طلبك قيد المراجعة · آخر تحقق ${time}`;
  return `آخر تحقق ${time}`;
}

/** The state mark: the request's icon in a soft seal, with a ring that breathes while it is checked. */
function WaitingMark({ icon: Icon, busy, tone }: { icon: LucideIcon; busy: boolean; tone: Waiting["tone"] }) {
  const color = usePalette();
  const reduced = useReducedMotion();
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
  googleNotice?: string;
  onRefresh: () => void;
  onLogout: () => void;
  onGoogleContinue?: () => void;
}) {
  const color = usePalette();
  const w = waiting[membership || ""] || unlinked;
  const result = refreshResult(membership, busy, checkedAt);
  return (
    <AuthFrame publicAuth title={w.title} subtitle={name || "حساب المبيعات"} alternate>
      <View style={styles.status}>
        <WaitingMark icon={w.icon} busy={busy} tone={w.tone} />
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
          {!!result && <Animated.View key={result} entering={FadeIn.duration(180).reduceMotion(ReduceMotion.System)}>
            <Txt kind="small" tone="soft" style={styles.center}>{result}</Txt>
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
          <Field label="كلمة المرور الجديدة" password value={password} onChangeText={setPassword} error={pError} autoComplete="new-password" textContentType="newPassword" />
          <Field label="تأكيد كلمة المرور" password value={confirm} onChangeText={setConfirm} error={cError} autoComplete="new-password" textContentType="newPassword" onSubmitEditing={send} />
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
  center: { textAlign: "center" },
});
