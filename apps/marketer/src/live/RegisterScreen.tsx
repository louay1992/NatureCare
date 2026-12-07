import React, { useEffect, useRef, useState } from "react";
import { BackHandler, TextInput, View } from "react-native";
import { randomUUID } from "expo-crypto";
import { Banner, Chip, Field, Txt } from "../design/kit";
import { SkeletonBlock } from "@naturecare/ui";
import { radius, space, touch } from "../design/tokens";
import { localPhone, registerProblems, type RegisterForm } from "./model";
import { service, ServerError } from "./api";
import { AuthAction } from "./AuthAction";
import { AuthFrame, AuthLink } from "./AuthFrame";
import { GoogleAuthButton } from "./GoogleSignup";
import { googleSignupStatus } from "./google";
import { provinceView } from "./storefront/listStates";

// Pill placeholders in the widths of short province names, so the row keeps its shape while the list loads.
const provinceWidths = [72, 88, 64, 80];

export function RegisterScreen({ googleEnabled, onBack, onRegistered }: {
  googleEnabled: boolean;
  onBack: () => void;
  onRegistered: (phone: string, password: string, withGoogle: boolean) => Promise<boolean>;
}) {
  const [f, setF] = useState<RegisterForm>({ name: "", phone: "", province: "", password: "", confirm: "", code: "" });
  const [touched, setTouched] = useState(false);
  const [provinces, setProvinces] = useState<{ id: string; name: string }[] | null>(null);
  const [loadError, setLoadError] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [googleSignup, setGoogleSignup] = useState(false);
  // One request id per attempt: a retry after a lost reply reuses it and the server answers "created" again.
  const request = useRef(randomUUID());
  const sending = useRef(false);
  const inputs = useRef<Partial<Record<keyof RegisterForm, React.ComponentRef<typeof TextInput>>>>({});
  const load = () => {
    setLoadError("");
    // Back to loading, so a retry after an empty or failed answer shows the placeholder chips again, not the old state.
    setProvinces(null);
    service.provinces().then(setProvinces).catch(() => setLoadError("تعذّر تحميل المحافظات. تحققي من الإنترنت."));
  };
  useEffect(() => {
    let active = true;
    service.provinces().then((p) => active && setProvinces(p)).catch(() => active && setLoadError("تعذّر تحميل المحافظات. تحققي من الإنترنت."));
    return () => { active = false; };
  }, []);
  useEffect(() => {
    if (!googleEnabled) return;
    let active = true;
    void googleSignupStatus().then(({ available }) => {
      if (active) setGoogleSignup(available);
    }).catch(() => {});
    return () => { active = false; };
  }, [googleEnabled]);
  // Android back returns to sign-in instead of leaving the app.
  useEffect(() => {
    const h = BackHandler.addEventListener("hardwareBackPress", () => {
      if (!sending.current) onBack();
      return true;
    });
    return () => h.remove();
  }, [onBack]);
  const problems = touched ? registerProblems(f) : {};
  const provinceState = provinceView(provinces, loadError);
  const set = (k: keyof RegisterForm) => (v: string) => { setF((x) => ({ ...x, [k]: v })); setError(""); };
  async function submit(withGoogle = false) {
    setTouched(true);
    const errors = registerProblems(f);
    const first = Object.keys(errors)[0] as keyof RegisterForm | undefined;
    if (first) { inputs.current[first]?.focus(); return; }
    if (sending.current) return;
    sending.current = true;
    setBusy(true);
    setError("");
    const phone = localPhone(f.phone);
    try {
      await service.register({
        request: request.current, code: f.code.trim().toUpperCase(), name: f.name.trim(), phone,
        province_id: f.province, password: f.password, ...(withGoogle ? { with_google: true } : {}),
      });
      if (!(await onRegistered(phone, f.password, withGoogle)))
        setError("تم حفظ طلب الانضمام. تعذّر تسجيل الدخول، حاولي مجددًا أو ادخلي برقم موبايلك وكلمة المرور.");
    } catch (e) {
      setError((e as Error).message);
      // A refusal (wrong code, existing account) is final for this attempt; a network failure keeps the same id.
      if (e instanceof ServerError && e.definitive) request.current = randomUUID();
    } finally {
      sending.current = false;
      setBusy(false);
    }
  }
  return (
    <AuthFrame publicAuth title="إنشاء حساب مسوّقة" subtitle="انضمّي إلى فريق مبيعات" alternate>
            {touched && Object.keys(problems).length > 0 && <Banner tone="warning" message="راجعي الحقول المعلّمة قبل إرسال طلب الانضمام." />}
            <Banner tone="info" message="بعد التسجيل يصل طلبك إلى مشرفة الفريق. تظهر المنتجات والأسعار بعد موافقتها." />
            <Field editable={!busy} label="الاسم الكامل" inputRef={(input) => { inputs.current.name = input ?? undefined; }} value={f.name} onChangeText={set("name")} error={problems.name} autoComplete="name" textContentType="name" maxLength={120} />
            <Field editable={!busy} label="رقم الموبايل" inputRef={(input) => { inputs.current.phone = input ?? undefined; }} ltr value={f.phone} onChangeText={set("phone")} error={problems.phone} keyboardType="phone-pad" autoComplete="tel" textContentType="telephoneNumber" placeholder="09xx xxx xxx" />
            <View style={{ gap: space.sm }}>
              <Txt kind="small" tone="soft">المحافظة</Txt>
              {/* Four states (listStates.ts): an empty answer used to draw a blank row she could not pick from, with
                  no reason and no retry; loading is shaped like the chips that will replace it. */}
              {provinceState === "ready" ? (
                <View style={{ flexDirection: "row-reverse", flexWrap: "wrap", gap: space.sm }}>
                  {provinces?.map((p) => <Chip key={p.id} title={p.name} active={f.province === p.id} onPress={() => set("province")(p.id)} />)}
                </View>
              ) : provinceState === "failed" ? (
                <Banner tone="warning" message={loadError} action={{ title: "إعادة المحاولة", onPress: load }} />
              ) : provinceState === "empty" ? (
                <Banner tone="info" message="لا توجد محافظات متاحة للتسجيل الآن. أعيدي المحاولة بعد قليل أو تواصلي مع مشرفة فريقك."
                  action={{ title: "إعادة المحاولة", onPress: load }} />
              ) : (
                <View accessible accessibilityLabel="جارٍ تحميل المحافظات" accessibilityState={{ busy: true }}
                  style={{ flexDirection: "row-reverse", flexWrap: "wrap", gap: space.sm }}>
                  {/* Each pill sits in a touch-tall slot like the chip's press area, so the row does not jump when they arrive. */}
                  {provinceWidths.map((width) => (
                    <View key={width} style={{ minHeight: touch, justifyContent: "center" }}>
                      <SkeletonBlock width={width} height={38} radius={radius.pill} />
                    </View>
                  ))}
                </View>
              )}
              {!!problems.province && <Txt kind="small" tone="danger">{problems.province}</Txt>}
            </View>
            <Field editable={!busy} label="كلمة مرور NatureCare" hint="استخدميها للدخول برقم موبايلك." inputRef={(input) => { inputs.current.password = input ?? undefined; }} password value={f.password} onChangeText={set("password")} error={problems.password} autoComplete="new-password" textContentType="newPassword" />
            <Field editable={!busy} label="تأكيد كلمة المرور" inputRef={(input) => { inputs.current.confirm = input ?? undefined; }} password value={f.confirm} onChangeText={set("confirm")} error={problems.confirm} autoComplete="new-password" textContentType="newPassword" />
            <Field editable={!busy} label="كود الفريق" inputRef={(input) => { inputs.current.code = input ?? undefined; }} ltr value={f.code} onChangeText={set("code")} error={problems.code} autoCapitalize="characters" autoCorrect={false} hint="تأخذينه من مشرفة فريقك." maxLength={24} returnKeyType="go" onSubmitEditing={() => void submit()} />
            {!!error && <Banner tone="danger" message={error} />}
            <AuthAction register loading={busy} onPress={() => void submit()} />
            {googleEnabled && googleSignup && (
              <GoogleAuthButton title="إنشاء الحساب والمتابعة إلى Google" disabled={busy} onPress={() => void submit(true)} />
            )}
            <AuthLink publicAuth title="لديّ حساب — تسجيل الدخول" disabled={busy} onPress={onBack} />
    </AuthFrame>
  );
}
