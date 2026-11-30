import React, { useEffect, useRef, useState } from "react";
import { BackHandler, TextInput, View } from "react-native";
import { randomUUID } from "expo-crypto";
import { Banner, Chip, Field, Txt } from "../design/kit";
import { space } from "../design/tokens";
import { localPhone, registerProblems, type RegisterForm } from "./model";
import { service, ServerError } from "./api";
import { AuthAction } from "./AuthAction";
import { AuthFrame, AuthLink } from "./AuthFrame";

export function RegisterScreen({ onBack, onRegistered }: { onBack: () => void; onRegistered: (phone: string, password: string) => Promise<void> }) {
  const [f, setF] = useState<RegisterForm>({ name: "", phone: "", province: "", password: "", confirm: "", code: "" });
  const [touched, setTouched] = useState(false);
  const [provinces, setProvinces] = useState<{ id: string; name: string }[] | null>(null);
  const [loadError, setLoadError] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  // One request id per attempt: a retry after a lost reply reuses it and the server answers "created" again.
  const request = useRef(randomUUID());
  const sending = useRef(false);
  const inputs = useRef<Partial<Record<keyof RegisterForm, React.ComponentRef<typeof TextInput>>>>({});
  const load = () => {
    setLoadError("");
    service.provinces().then(setProvinces).catch(() => setLoadError("تعذّر تحميل المحافظات. تحققي من الإنترنت."));
  };
  useEffect(() => {
    let active = true;
    service.provinces().then((p) => active && setProvinces(p)).catch(() => active && setLoadError("تعذّر تحميل المحافظات. تحققي من الإنترنت."));
    return () => { active = false; };
  }, []);
  // Android back returns to sign-in instead of leaving the app.
  useEffect(() => {
    const h = BackHandler.addEventListener("hardwareBackPress", () => {
      if (!sending.current) onBack();
      return true;
    });
    return () => h.remove();
  }, [onBack]);
  const problems = touched ? registerProblems(f) : {};
  const set = (k: keyof RegisterForm) => (v: string) => { setF((x) => ({ ...x, [k]: v })); setError(""); };
  async function submit() {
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
      await service.register({ request: request.current, code: f.code.trim().toUpperCase(), name: f.name.trim(), phone, province_id: f.province, password: f.password });
      await onRegistered(phone, f.password);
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
              {provinces ? (
                <View style={{ flexDirection: "row-reverse", flexWrap: "wrap", gap: space.sm }}>
                  {provinces.map((p) => <Chip key={p.id} title={p.name} active={f.province === p.id} onPress={() => set("province")(p.id)} />)}
                </View>
              ) : loadError ? (
                <Banner tone="warning" message={loadError} action={{ title: "إعادة المحاولة", onPress: load }} />
              ) : (
                <Txt kind="small" tone="faint">جارٍ تحميل المحافظات…</Txt>
              )}
              {!!problems.province && <Txt kind="small" tone="danger">{problems.province}</Txt>}
            </View>
            <Field editable={!busy} label="كلمة المرور" inputRef={(input) => { inputs.current.password = input ?? undefined; }} password value={f.password} onChangeText={set("password")} error={problems.password} autoComplete="new-password" textContentType="newPassword" />
            <Field editable={!busy} label="تأكيد كلمة المرور" inputRef={(input) => { inputs.current.confirm = input ?? undefined; }} password value={f.confirm} onChangeText={set("confirm")} error={problems.confirm} autoComplete="new-password" textContentType="newPassword" />
            <Field editable={!busy} label="كود الفريق" inputRef={(input) => { inputs.current.code = input ?? undefined; }} ltr value={f.code} onChangeText={set("code")} error={problems.code} autoCapitalize="characters" autoCorrect={false} hint="تأخذينه من مشرفة فريقك." maxLength={24} returnKeyType="go" onSubmitEditing={() => void submit()} />
            {!!error && <Banner tone="danger" message={error} />}
            <AuthAction register loading={busy} onPress={() => void submit()} />
            <AuthLink publicAuth title="لديّ حساب — تسجيل الدخول" disabled={busy} onPress={onBack} />
    </AuthFrame>
  );
}
