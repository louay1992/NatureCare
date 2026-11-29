import React, { useState } from "react";
import { KeyboardAvoidingView, Platform, Pressable, ScrollView, View } from "react-native";
import Animated, { FadeInDown, ReduceMotion } from "react-native-reanimated";
import { Banner, Button, Card, Field, Txt } from "../design/kit";
import { LiveBrandMark } from "./BrandLogo";
import { font, space } from "../design/tokens";
import { usePalette } from "../design/Theme";
import { localPhone, phoneProblem } from "./model";
import { service } from "./api";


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
  onBiometric,
}: {
  busy: boolean;
  error: string;
  notice?: string;
  environment?: string;
  onLogin: (phone: string, password: string) => void;
  onRegister?: () => void;
  onBiometric?: () => void;
}) {
  const color = usePalette();
  const [phone, setPhone] = useState("");
  const [password, setPassword] = useState("");
  const [touched, setTouched] = useState(false);
  const [help, setHelp] = useState(false);
  const phoneError = touched ? phoneProblem(phone) : "";
  const passwordError = touched && !password ? "أدخلي كلمة المرور." : "";
  const submit = () => {
    setTouched(true);
    if (phoneProblem(phone) || !password) return;
    onLogin(localPhone(phone), password);
  };
  return (
    <KeyboardAvoidingView style={{ flex: 1, backgroundColor: color.ivory }} behavior={Platform.OS === "ios" ? "padding" : "height"}>
      <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ flexGrow: 1, padding: space.lg, justifyContent: "center" }}>
        <Brand subtitle="تطبيق المسوّقات" />
        <Animated.View entering={FadeInDown.duration(260).reduceMotion(ReduceMotion.System)}>
          <Card style={{ gap: space.lg }}>
            <Txt kind="title">تسجيل الدخول</Txt>
            {!!environment && <Banner tone="warning" message={environment} />}
            {!!notice && <Banner tone="info" message={notice} />}
            <Field
              label="رقم الموبايل"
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
            />
            <Field
              label="كلمة المرور"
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
            {!!error && <Banner tone="danger" message={error} />}
            <Button title="دخول" loading={busy} onPress={submit} />
            {onBiometric && <Button title="الدخول بالبصمة أو الوجه" disabled={busy} variant="secondary" onPress={onBiometric} />}
            {onRegister && <Button variant="secondary" title="مسوّقة جديدة؟ أنشئي حساباً" onPress={onRegister} />}
            {/* A quiet text link: the third stacked button competed with signing in and creating an account. */}
            <Pressable accessibilityRole="button" accessibilityState={{ expanded: help }} onPress={() => setHelp((v) => !v)}
              style={({ pressed }) => ({ alignSelf: "center", minHeight: 48, justifyContent: "center", paddingHorizontal: space.md, opacity: pressed ? 0.6 : 1 })}>
              <Txt kind="small" tone="brand" style={{ textDecorationLine: "underline" }}>نسيتِ كلمة المرور؟</Txt>
            </Pressable>
            {help && (
              <Banner
                tone="info"
                message="الحسابات تُدار من الإدارة. اطلبي من مشرفة فريقك أو من الإدارة إعادة تعيين كلمة المرور، وسيصلك رقم الموبايل نفسه مع كلمة جديدة."
              />
            )}
          </Card>
        </Animated.View>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const waiting: Record<string, { title: string; body: string; tone: "info" | "danger" | "warning" }> = {
  pending: { title: "بانتظار موافقة المشرفة", body: "وصل طلب انضمامك إلى فريقك. عندما تعتمده المشرفة تظهر المنتجات والطلبات هنا مباشرة.", tone: "info" },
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
}: {
  name: string;
  team: string | null;
  membership: string | null;
  busy: boolean;
  error: string;
  onRefresh: () => void;
  onLogout: () => void;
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
        <Txt kind="title">{w.title}</Txt>
        {!!team && <Txt tone="soft">الفريق: {team}</Txt>}
        <Banner tone={w.tone} message={w.body} />
        {!!error && <Banner tone="danger" message={error} />}
        <Button title="تحديث الحالة" loading={busy} onPress={onRefresh} />
        <Button variant="ghost" title="تسجيل الخروج" onPress={onLogout} />
      </Card>
    </ScrollView>
  );
}

export function ChangePasswordScreen({ name, onDone, onLogout }: { name: string; onDone: () => Promise<void>; onLogout: () => void }) {
  const color = usePalette();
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
    <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ flexGrow: 1, padding: space.lg, justifyContent: "center", backgroundColor: color.ivory }}>
      <Brand subtitle={name || "حساب المبيعات"} />
      <Card style={{ gap: space.lg }}>
        <Txt kind="title">اختاري كلمة مرور جديدة</Txt>
        <Banner tone="info" message="دخلتِ بكلمة مؤقتة من الإدارة. اختاري كلمة خاصة بك قبل المتابعة؛ لن تعمل الكلمة المؤقتة بعد ذلك." />
        <Field label="كلمة المرور الجديدة" password value={password} onChangeText={setPassword} error={pError} autoComplete="new-password" textContentType="newPassword" />
        <Field label="تأكيد كلمة المرور" password value={confirm} onChangeText={setConfirm} error={cError} autoComplete="new-password" textContentType="newPassword" onSubmitEditing={() => void save()} />
        {!!error && <Banner tone="danger" message={error} />}
        <Button title="حفظ ومتابعة" loading={busy} onPress={() => void save()} />
        <Button variant="ghost" title="تسجيل الخروج" onPress={onLogout} />
      </Card>
    </ScrollView>
  );
}
