import React, { useEffect, useEffectEvent, useRef, useState } from "react";
import { BackHandler, Platform, TextInput, View } from "react-native";
import { randomUUID } from "expo-crypto";
import { SkeletonBlock, WebForm, WebFormSubmit } from "@naturecare/ui";
import { Banner, Chip, Field, Txt } from "../design/kit";
import { radius, space, touch } from "../design/tokens";
import { localPhone, registerProblems, type RegisterForm } from "./model";
import { registerRequestFor, visibleProblems, type RegisterRequest, type RegisterSent } from "./authDrafts";
import { service, ServerError } from "./api";
import { AuthAction } from "./AuthAction";
import { AuthFrame, AuthLink } from "./AuthFrame";
import { GoogleAuthButton } from "./GoogleSignup";
import { googleSignupStatus } from "./google";
import { provinceView } from "./storefront/listStates";
import { draftOf, readDraft, REGISTER_DRAFT_KEY, type RegisterDraft } from "./web/registerDraft";

// Web only: the fields that are not secret wait in this tab while she is away (web/registerDraft.ts). AuthPages seeds
// its drafts from here on a reload, and this page writes them back while it is open.
const tabStore = (): Storage | null => {
  if (Platform.OS !== "web") return null;
  try { return typeof sessionStorage === "undefined" ? null : sessionStorage; } catch { return null; }
};
/** The registration draft this tab kept across a reload (web), or null. */
export function savedRegisterDraft(): RegisterDraft | null {
  try { return readDraft(tabStore()?.getItem(REGISTER_DRAFT_KEY)); } catch { return null; }
}

// Pill placeholders in the widths of short province names, so the row keeps its shape while the list loads.
const provinceWidths = [72, 88, 64, 80];

type Province = { id: string; name: string };

/**
 * The sign-up page. What she types, whether she has pressed submit, the request id and the province list are all held
 * by AuthPages and passed in, because this page is unmounted every time she turns to sign-in: kept here, they were
 * wiped by «لديّ حساب» and back (authDrafts.ts). Only what belongs to this visit stays local: the error, busy state and
 * Google availability.
 */
export function RegisterScreen({ googleEnabled, onBack, onRegistered, form: f, touched, onField, onTouched, requestRef, provinces, onProvinces }: {
  googleEnabled: boolean;
  onBack: () => void;
  onRegistered: (phone: string, password: string, withGoogle: boolean) => Promise<boolean>;
  form: RegisterForm;
  touched: boolean;
  onField: (key: keyof RegisterForm, value: string) => void;
  onTouched: () => void;
  /** One request id per attempt: a retry after a lost reply reuses it and the server answers "created" again. Held
   *  by AuthPages so the rule also survives a turn to sign-in and back; filled lazily on the first submit. */
  requestRef: React.RefObject<RegisterRequest | null>;
  /** null while loading; cached by AuthPages so coming back does not hide her chosen chip behind a reload. */
  provinces: Province[] | null;
  onProvinces: (provinces: Province[] | null) => void;
}) {
  const { name, phone, province, code } = f;
  useEffect(() => {
    const store = tabStore();
    if (!store) return;
    try {
      const draft = draftOf({ name, phone, province, code });
      if (Object.values(draft).some(Boolean)) store.setItem(REGISTER_DRAFT_KEY, JSON.stringify(draft));
      else store.removeItem(REGISTER_DRAFT_KEY);
    } catch { /* storage refused: the form still works */ }
  }, [name, phone, province, code]);
  const [loadError, setLoadError] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [googleSignup, setGoogleSignup] = useState(false);
  // Created on first use rather than per render, so expo-crypto runs once per attempt; kept for a retry only while the
  // details are the ones it was sent with (registerRequestFor).
  const requestId = (details: RegisterSent) => (requestRef.current = registerRequestFor(requestRef.current, details, randomUUID)).id;
  const sending = useRef(false);
  const inputs = useRef<Partial<Record<keyof RegisterForm, React.ComponentRef<typeof TextInput>>>>({});
  const load = () => {
    setLoadError("");
    // Back to loading, so a retry after an empty or failed answer shows the placeholder chips again, not the old state.
    onProvinces(null);
    service.provinces().then(onProvinces).catch(() => setLoadError("تعذّر تحميل المحافظات. تحققي من الإنترنت."));
  };
  // Fetched once per auth flow: a list already cached by AuthPages is shown as it is. Read through an effect event so
  // the fetch runs on mount only, not again whenever the parent passes a new callback. The answer goes into the
  // parent's cache even if she turned to sign-in meanwhile (AuthPages is still there to keep it); only this page's
  // own error state is guarded, because it may be gone.
  const fetchProvinces = useEffectEvent((active: () => boolean) => {
    // An empty answer is not a list to keep: coming back fetches again, as the page did before AuthPages cached it.
    if (provinces?.length) return;
    service.provinces().then(onProvinces).catch(() => active() && setLoadError("تعذّر تحميل المحافظات. تحققي من الإنترنت."));
  });
  useEffect(() => {
    let active = true;
    fetchProvinces(() => active);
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
  // Android back returns to sign-in instead of leaving the app. AuthPages now re-renders on every keystroke and hands
  // down a new onBack each time; the effect event reads the latest one, so the listener is added once, not per letter.
  const back = useEffectEvent(() => { if (!sending.current) onBack(); });
  useEffect(() => {
    const h = BackHandler.addEventListener("hardwareBackPress", () => {
      back();
      return true;
    });
    return () => h.remove();
  }, []);
  // A field speaks once she has left it with something typed, never while she types (SA-11); «إنشاء الحساب» shows all.
  const [leftKeys, setLeftKeys] = useState<(keyof RegisterForm)[]>([]);
  const left = (k: keyof RegisterForm) => () => setLeftKeys((keys) => (keys.includes(k) ? keys : [...keys, k]));
  const problems = visibleProblems(registerProblems(f), f, leftKeys, touched);
  const provinceState = provinceView(provinces, loadError);
  const set = (k: keyof RegisterForm) => (v: string) => { onField(k, v); setError(""); };
  async function submit(withGoogle = false) {
    onTouched();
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
        request: requestId({ code: f.code.trim().toUpperCase(), name: f.name.trim(), phone, province: f.province, password: f.password, withGoogle }),
        code: f.code.trim().toUpperCase(), name: f.name.trim(), phone,
        province_id: f.province, password: f.password, ...(withGoogle ? { with_google: true } : {}),
      });
      try { tabStore()?.removeItem(REGISTER_DRAFT_KEY); } catch { /* storage refused */ }
      if (!(await onRegistered(phone, f.password, withGoogle)))
        setError("تم حفظ طلب الانضمام. تعذّر تسجيل الدخول، حاولي مجددًا أو ادخلي برقم موبايلك وكلمة المرور.");
    } catch (e) {
      setError((e as Error).message);
      // A refusal (wrong code, existing account) is final for this attempt; a network failure keeps the same id.
      if (e instanceof ServerError && e.definitive) requestRef.current = null;
    } finally {
      sending.current = false;
      setBusy(false);
    }
  }
  return (
    <AuthFrame publicAuth title="إنشاء حساب مسوّقة" subtitle="انضمّي إلى فريق مبيعات" alternate>
      {/* A real form in the browser: the password manager saves the new account under her phone. */}
      <WebForm onSubmit={() => void submit()}>
        <WebFormSubmit fallback={() => void submit()}>{(send) => <>
            {touched && Object.keys(problems).length > 0 && <Banner tone="warning" message="راجعي الحقول المعلّمة قبل إرسال طلب الانضمام." />}
            <Banner tone="info" message="بعد التسجيل يصل طلبك إلى مشرفة الفريق. تظهر المنتجات والأسعار بعد موافقتها." />
            <Field editable={!busy} label="الاسم الكامل" inputRef={(input) => { inputs.current.name = input ?? undefined; }} value={f.name} onChangeText={set("name")} error={problems.name} autoComplete="name" textContentType="name" maxLength={120}
              returnKeyType="next" submitBehavior="submit" onSubmitEditing={() => inputs.current.phone?.focus()} onBlur={left("name")} />
            <Field editable={!busy} label="رقم الموبايل" inputRef={(input) => { inputs.current.phone = input ?? undefined; }} ltr value={f.phone} onChangeText={set("phone")} error={problems.phone} keyboardType="phone-pad" autoComplete={Platform.OS === "web" ? "username" : "tel"} textContentType="telephoneNumber" placeholder="09xx xxx xxx"
              returnKeyType="next" submitBehavior="submit" onSubmitEditing={() => inputs.current.password?.focus()} onBlur={left("phone")} />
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
            <Field editable={!busy} label="كلمة مرور NatureCare" hint="استخدميها للدخول برقم موبايلك." inputRef={(input) => { inputs.current.password = input ?? undefined; }} password value={f.password} onChangeText={set("password")} error={problems.password} autoComplete="new-password" textContentType="newPassword"
              returnKeyType="next" submitBehavior="submit" onSubmitEditing={() => inputs.current.confirm?.focus()} onBlur={left("password")} />
            <Field editable={!busy} label="تأكيد كلمة المرور" inputRef={(input) => { inputs.current.confirm = input ?? undefined; }} password value={f.confirm} onChangeText={set("confirm")} error={problems.confirm} autoComplete="new-password" textContentType="newPassword"
              returnKeyType="next" submitBehavior="submit" onSubmitEditing={() => inputs.current.code?.focus()} onBlur={left("confirm")} />
            <Field editable={!busy} label="كود الفريق" inputRef={(input) => { inputs.current.code = input ?? undefined; }} ltr value={f.code} onChangeText={set("code")} error={problems.code} autoCapitalize="characters" autoCorrect={false} hint="تأخذينه من مشرفة فريقك." maxLength={24} returnKeyType="go" onSubmitEditing={send}
              onBlur={left("code")} />
            {!!error && <Banner tone="danger" message={error} />}
            <AuthAction register loading={busy} onPress={send} />
            {googleEnabled && googleSignup && (
              <GoogleAuthButton title="إنشاء الحساب والمتابعة إلى Google" disabled={busy} onPress={() => void submit(true)} />
            )}
            <AuthLink publicAuth title="لديّ حساب — تسجيل الدخول" disabled={busy} onPress={onBack} />
        </>}</WebFormSubmit>
      </WebForm>
    </AuthFrame>
  );
}
