import React, { useEffect, useRef, useState } from "react";
import { BackHandler, KeyboardAvoidingView, Platform, ScrollView, View } from "react-native";
import Animated, { FadeInDown, ReduceMotion } from "react-native-reanimated";
import { randomUUID } from "expo-crypto";
import { Banner, Button, Card, Chip, Field, Txt } from "../design/kit";
import { space } from "../design/tokens";
import { usePalette } from "../design/Theme";
import { localPhone, registerProblems, type RegisterForm } from "./model";
import { service, ServerError } from "./api";
import { Brand } from "./AuthScreen";

export function RegisterScreen({ onBack, onRegistered }: { onBack: () => void; onRegistered: (phone: string, password: string) => Promise<void> }) {
  const color = usePalette();
  const [f, setF] = useState<RegisterForm>({ name: "", phone: "", province: "", password: "", confirm: "", code: "" });
  const [touched, setTouched] = useState(false);
  const [provinces, setProvinces] = useState<{ id: string; name: string }[] | null>(null);
  const [loadError, setLoadError] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  // One request id per attempt: a retry after a lost reply reuses it and the server answers "created" again.
  const request = useRef(randomUUID());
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
      onBack();
      return true;
    });
    return () => h.remove();
  }, [onBack]);
  const problems = touched ? registerProblems(f) : {};
  const set = (k: keyof RegisterForm) => (v: string) => { setF((x) => ({ ...x, [k]: v })); setError(""); };
  async function submit() {
    setTouched(true);
    if (Object.keys(registerProblems(f)).length || busy) return;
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
      setBusy(false);
    }
  }
  return (
    <KeyboardAvoidingView style={{ flex: 1, backgroundColor: color.ivory }} behavior={Platform.OS === "ios" ? "padding" : "height"}>
      <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ flexGrow: 1, padding: space.lg, justifyContent: "center" }}>
        <Brand subtitle="انضمّي إلى فريق مبيعات" />
        <Animated.View entering={FadeInDown.duration(260).reduceMotion(ReduceMotion.System)}>
          <Card style={{ gap: space.lg }}>
            <Txt kind="title">إنشاء حساب مسوّقة</Txt>
            <Banner tone="info" message="بعد التسجيل يصل طلبك إلى مشرفة الفريق. تظهر المنتجات والأسعار بعد موافقتها." />
            <Field label="الاسم الكامل" value={f.name} onChangeText={set("name")} error={problems.name} autoComplete="name" textContentType="name" maxLength={120} />
            <Field label="رقم الموبايل" ltr value={f.phone} onChangeText={set("phone")} error={problems.phone} keyboardType="phone-pad" autoComplete="tel" textContentType="telephoneNumber" placeholder="09xx xxx xxx" />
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
            <Field label="كلمة المرور" password value={f.password} onChangeText={set("password")} error={problems.password} autoComplete="new-password" textContentType="newPassword" />
            <Field label="تأكيد كلمة المرور" password value={f.confirm} onChangeText={set("confirm")} error={problems.confirm} autoComplete="new-password" textContentType="newPassword" />
            <Field label="كود الفريق" ltr value={f.code} onChangeText={set("code")} error={problems.code} autoCapitalize="characters" autoCorrect={false} hint="تأخذينه من مشرفة فريقك." maxLength={24} returnKeyType="go" onSubmitEditing={() => void submit()} />
            {!!error && <Banner tone="danger" message={error} />}
            <Button send title="إنشاء الحساب" loading={busy} onPress={() => void submit()} />
            <Button variant="ghost" small title="لديّ حساب — تسجيل الدخول" onPress={onBack} />
          </Card>
        </Animated.View>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}
