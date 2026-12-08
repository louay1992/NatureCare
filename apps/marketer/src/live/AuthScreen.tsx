import React, { useEffect, useRef, useState } from "react";
import { AccessibilityInfo, Platform, ScrollView, View, type TextInput } from "react-native";
import Animated, { ReduceMotion, useAnimatedStyle, useSharedValue, withSequence } from "react-native-reanimated";
import { CheckCircle2, LockKeyhole, Smartphone, UserPlus } from "lucide-react-native";
import { useNotify } from "../design/Feedback";
import { shakesFields } from "./authErrors";
import { Banner, Button, Card, Field, Txt } from "../design/kit";
import { LiveBrandMark } from "./BrandLogo";
import { font, space } from "../design/tokens";
import { usePalette } from "../design/Theme";
import { localPhone, phoneProblem } from "./model";
import { service } from "./api";
import { timing } from "../design/motion";
import { AuthAction } from "./AuthAction";
import { AuthFrame, AuthLink } from "./AuthFrame";
import { GoogleAuthButton, GoogleSignup } from "./GoogleSignup";

export function Brand({ subtitle }: { subtitle: string }) {
  return (
    <View style={{ alignItems: "center", gap: space.sm, paddingVertical: space.xl }}>
      <LiveBrandMark size={84} label="شعار NatureCare" />
      {/* The Latin wordmark uses Playfair Display, a high-contrast serif that matches the gold bag. */}
      <Txt kind="display" tone="brand" style={{ textAlign: "center", fontFamily: font.wordmark, fontSize: 32, lineHeight: 44, letterSpacing: 0.3, writingDirection: "ltr" }}>
        NatureCare
      </Txt>
      <Txt tone="soft" style={{ textAlign: "center" }}>
        {subtitle}
      </Txt>
    </View>
  );
}


export function AuthScreen({
  busy,
  error,
  notice,
  environment,
  onLogin,
  onRegister,
  onGoogle,
  phone: heldPhone,
  password: heldPassword,
  onPhone,
  onPassword,
}: {
  busy: boolean;
  error: string;
  notice?: string;
  environment?: string;
  onLogin: (phone: string, password: string) => void;
  onRegister?: () => void;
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
  const [help, setHelp] = useState(false);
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
  const phoneError = touched ? phoneProblem(phone) : "";
  const passwordError = touched && !password ? "أدخلي كلمة المرور." : "";
  const current = !!error && attempt?.phone === phone && attempt?.password === password;
  const refused = current && shakesFields(error);
  const submit = () => {
    setTouched(true);
    if (busy || phoneProblem(phone) || !password) return;
    setAttempt({ phone, password });
    onLogin(localPhone(phone), password);
  };
  return (
    <AuthFrame publicAuth title="تسجيل الدخول" lead="أهلًا بعودتكِ" subtitle="تطبيق المسوّقات">
      {!!environment && <Banner tone="warning" message={environment} />}
      {!!notice && <Banner tone="info" message={notice} />}
      {/* The gap leaves room for the focus glow around each box and keeps the next label clear of it. */}
      <Animated.View style={[{ gap: space.lg + space.xs }, shake]} testID="sign-in-fields">
        <Field
          label="رقم الموبايل"
          icon={Smartphone}
          glow
          invalid={refused}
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
        <Field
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
          onSubmitEditing={submit}
        />
      </Animated.View>
      {current && <Banner tone="danger" message={error} />}
      <View style={{ gap: space.sm, marginTop: space.sm }}>
        <AuthAction loading={busy} onPress={submit} />
        {onGoogle && <GoogleAuthButton title="الدخول بحساب Google المربوط" disabled={busy} onPress={onGoogle} />}
        <AuthLink publicAuth title="نسيتِ كلمة المرور؟" expanded={help} onPress={() => setHelp((v) => !v)} />
        {help && <Banner tone="info" message="لاستعادة الدخول، اطلبي من مشرفة فريقكِ أو الإدارة إعادة تعيين كلمة المرور. بعدها تدخلين بكلمة مؤقتة وتختارين كلمة جديدة." />}
        {onRegister && <AuthLink publicAuth wide icon={UserPlus} title="مسوّقة جديدة؟ أنشئي حسابًا" disabled={busy} onPress={onRegister} />}
      </View>
    </AuthFrame>
  );
}

const waiting: Record<string, { title: string; body: string; tone: "info" | "danger" | "warning" }> = {
  pending: { title: "بانتظار موافقة المشرفة", body: "وصل طلب انضمامك إلى فريقك. عندما تعتمده المشرفة تظهر المنتجات والطلبات هنا مباشرة.", tone: "info" },
  approved: { title: "تم اعتماد عضويتك", body: "يمكنك متابعة الدخول إلى فريقك.", tone: "info" },
  rejected: { title: "لم تتم الموافقة على الانضمام", body: "تواصلي مع مشرفة الفريق لمعرفة السبب أو لإعادة الطلب.", tone: "danger" },
  suspended: { title: "العضوية موقوفة", body: "تواصلي مع الإدارة لمعرفة السبب وإعادة التفعيل.", tone: "warning" },
};

export function WaitingScreen({
  name,
  team,
  membership,
  busy,
  error,
  onRefresh,
  onLogout,
  onGoogleContinue,
}: {
  name: string;
  team: string | null;
  membership: string | null;
  busy: boolean;
  error: string;
  onRefresh: () => void;
  onLogout: () => void;
  onGoogleContinue?: () => void;
}) {
  const color = usePalette();
  const w = waiting[membership || ""] || {
    title: "حسابك غير مرتبط بفريق",
    body: "اطلبي من الإدارة أو من مشرفة الفريق ربط حسابك بفريق المبيعات.",
    tone: "warning" as const,
  };
  return (
    <ScrollView contentContainerStyle={{ flexGrow: 1, padding: space.lg, justifyContent: "center", backgroundColor: color.ivory }}>
      <Brand subtitle={name || "حساب المبيعات"} />
      <Card style={{ gap: space.md }}>
        {membership === "pending" && (
          <View style={{ flexDirection: "row-reverse", alignItems: "center", gap: space.sm }} accessible accessibilityRole="text">
            <CheckCircle2 size={20} color={color.success} aria-hidden />
            <Txt kind="body" style={{ color: color.success, fontFamily: font.bold, flexShrink: 1 }}>تم إرسال طلب الانضمام</Txt>
          </View>
        )}
        <Txt kind="title">{w.title}</Txt>
        {!!team && (
          <View style={{ flexDirection: "row-reverse", alignItems: "center", gap: space.sm }}>
            {(membership === "pending" || membership === "approved") && <CheckCircle2 size={18} color={color.brand} aria-hidden />}
            <Txt tone="soft" style={{ flexShrink: 1 }}>الفريق: {team}</Txt>
          </View>
        )}
        <Banner tone={w.tone} message={w.body} />
        {!!error && <Banner tone="danger" message={error} />}
        {(membership === "pending" || onGoogleContinue) && (
          <GoogleSignup approved={membership === "approved"} onContinue={onGoogleContinue} />
        )}
        <Button title="تحديث الحالة" loading={busy} onPress={onRefresh} />
        <Button variant="ghost" title="تسجيل الخروج" onPress={onLogout} />
      </Card>
    </ScrollView>
  );
}

export function ChangePasswordScreen({ name, onDone, onLogout }: { name: string; onDone: () => Promise<void>; onLogout: () => void }) {
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [touched, setTouched] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const pError = touched && password.length < 8 ? "كلمة المرور 8 أحرف على الأقل." : "";
  const cError = touched && !pError && confirm !== password ? "كلمتا المرور غير متطابقتين." : "";
  async function save() {
    setTouched(true);
    if (password.length < 8 || confirm !== password || busy) return;
    setBusy(true);
    setError("");
    try {
      if (!(await service.changePassword(password))) throw Error("لم يتأكد النظام من تغيير كلمة المرور. أعيدي المحاولة.");
      await onDone();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <AuthFrame title="اختاري كلمة مرور جديدة" subtitle={name || "حساب المبيعات"} alternate>
        <Banner tone="info" message="دخلتِ بكلمة مؤقتة من الإدارة. اختاري كلمة خاصة بك قبل المتابعة؛ لن تعمل الكلمة المؤقتة بعد ذلك." />
        <Field label="كلمة المرور الجديدة" password value={password} onChangeText={setPassword} error={pError} autoComplete="new-password" textContentType="newPassword" />
        <Field label="تأكيد كلمة المرور" password value={confirm} onChangeText={setConfirm} error={cError} autoComplete="new-password" textContentType="newPassword" onSubmitEditing={() => void save()} />
        {!!error && <Banner tone="danger" message={error} />}
        <Button accent title="حفظ ومتابعة" loading={busy} onPress={() => void save()} />
        <AuthLink title="تسجيل الخروج" onPress={onLogout} />
    </AuthFrame>
  );
}
