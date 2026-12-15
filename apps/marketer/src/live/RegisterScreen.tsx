import React, { useEffect, useEffectEvent, useRef, useState } from "react";
import { BackHandler, Platform, TextInput, View } from "react-native";
import { ArrowRight, UserPlus } from "lucide-react-native";
import { Banner, Field } from "../design/kit";
import { Segmented, ChoiceField, WebForm, WebFormSubmit, provinceCountLabel, type ChoiceLabels } from "@naturecare/ui";
import { useCorners, usePalette } from "../design/Theme";
import { space, touch } from "../design/tokens";
import { registerProblems, type RegisterForm } from "./model";
import { SyrianMobileField } from "./SyrianMobileField";
import { visibleProblems } from "./authDrafts";
import { service } from "./api";
import { AuthAction } from "./AuthAction";
import { AuthFrame, AuthLink } from "./AuthFrame";
import { GoogleAuthButton } from "./GoogleSignup";
import { googleSignupStatus } from "./google";
import { provinceView } from "./storefront/listStates";
import { authSubtitle, sharedSalesWeb } from "./salesPlatform";
import type { RegistrationKind } from "./web/salesAccess";
import { assignmentCode, supervisorRegisterProblems } from "./supervisor/register";
import { draftOf, readDraft, REGISTER_DRAFT_KEY, type RegisterDraft } from "./web/registerDraft";

// Web only: the fields that are not secret wait in this tab while she is away (web/registerDraft.ts). AuthPages seeds
// its drafts from here on a reload, and this page writes them back while it is open.
const tabStore = (): Storage | null => {
  if (Platform.OS !== "web") return null;
  try { return typeof sessionStorage === "undefined" ? null : sessionStorage; } catch { return null; }
};
/** Drops the draft once the account exists. */
export function forgetRegisterDraft() {
  try { tabStore()?.removeItem(REGISTER_DRAFT_KEY); } catch { /* storage refused */ }
}
/** The registration draft this tab kept across a reload (web), or null. */
export function savedRegisterDraft(): RegisterDraft | null {
  try { return readDraft(tabStore()?.getItem(REGISTER_DRAFT_KEY)); } catch { return null; }
}

// The governorate field and its sheet (owner's auth brief, 7 December 2026): one field as wide as the form, a sheet with
// a search box, the count and every governorate the server offers for sign-up (ChoiceField in @naturecare/ui).
const provinceLabels: ChoiceLabels = {
  label: "المحافظة", placeholder: "اختاري المحافظة", search: "ابحثي عن محافظة", count: provinceCountLabel,
  loading: "جارٍ تحميل المحافظات…", noResults: "لا توجد نتائج مطابقة",
};

type Province = { id: string; name: string };

/**
 * The sign-up page. What she types, whether she has pressed submit and the province list are all held by AuthPages and
 * passed in, because this page is unmounted every time she turns to sign-in: kept here, they were wiped by «لديّ حساب»
 * and back (authDrafts.ts). Only what belongs to this visit stays local: the busy state and Google availability.
 *
 * «إنشاء الحساب» checks the fields here, then `onVerify` sends a code to her phone and turns to the code step
 * (owner's request, 9 December 2026); the account is created there, once the code is accepted (AuthPages). A refusal of
 * the creation itself (a wrong team code) comes back here as `serverError`.
 */
export function RegisterScreen({ kind, onKind, googleEnabled, onBack, onVerify, serverError, form: f, touched, onField, onTouched, provinces, onProvinces }: {
  kind: RegistrationKind;
  onKind: (next: RegistrationKind) => void;
  googleEnabled: boolean;
  onBack: () => void;
  /** Sends the code (or reuses one already accepted for this phone) and turns to the code step; resolves to an error. */
  onVerify: (withGoogle: boolean) => Promise<string | null>;
  serverError?: string;
  form: RegisterForm;
  touched: boolean;
  onField: (key: keyof RegisterForm, value: string) => void;
  onTouched: () => void;
  /** null while loading; cached by AuthPages so coming back does not hide her chosen chip behind a reload. */
  provinces: Province[] | null;
  onProvinces: (provinces: Province[] | null) => void;
}) {
  const supervisor = kind === "supervisor";
  const { name, phone, province, code, teamName, teamCode } = f;
  useEffect(() => {
    const store = tabStore();
    if (!store) return;
    try {
      const draft = draftOf({ name, phone, province, code, kind, teamName, teamCode });
      if (Object.values(draft).some(Boolean)) store.setItem(REGISTER_DRAFT_KEY, JSON.stringify(draft));
      else store.removeItem(REGISTER_DRAFT_KEY);
    } catch { /* storage refused: the form still works */ }
  }, [name, phone, province, code, kind, teamName, teamCode]);
  const [loadError, setLoadError] = useState("");
  const [ownError, setError] = useState("");
  const [cleared, setCleared] = useState(false);
  const error = ownError || (cleared ? "" : serverError ?? "");
  const [busy, setBusy] = useState(false);
  const [googleSignup, setGoogleSignup] = useState(false);
  const sending = useRef(false);
  const color = usePalette();
  const corners = useCorners();
  const provinceField = useRef<{ open: () => void }>(null);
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
  const check = supervisor ? supervisorRegisterProblems : registerProblems;
  const problems = visibleProblems(check(f), f, leftKeys, touched);
  // The supervisor's assignment code, checked once it has its full shape: whose code it is and whose line (section 4).
  const [holder, setHolder] = useState<{ code: string; text: string; ok: boolean } | null>(null);
  const [checkAttempt, retryCheck] = useState(0);
  const wanted = supervisor && /^[A-Z][A-Z0-9]{7}$/.test(assignmentCode(f.code)) ? assignmentCode(f.code) : "";
  useEffect(() => {
    if (!wanted) return;
    let live = true;
    const timer = setTimeout(() => {
      service.supervisorCodeCheck(wanted).then(
        (r) => { if (live) setHolder({ code: wanted, ok: r.ok, text: r.ok ? `${r.holder_label}: ${r.holder_name} · ${r.line}` : r.error ?? "تعذّر التحقق من الكود." }); },
        (e) => { if (live) setHolder({ code: wanted, ok: false, text: (e as Error).message }); });
    }, 450);
    return () => { live = false; clearTimeout(timer); };
  }, [wanted, checkAttempt]);
  const shownHolder = holder && holder.code === wanted ? holder : null;
  const provinceState = provinceView(provinces, loadError);
  const set = (k: keyof RegisterForm) => (v: string) => { if (k === "code") setHolder(null); onField(k, v); setError(""); setCleared(true); };
  async function submit(withGoogle = false) {
    onTouched();
    const errors = check(f);
    const first = Object.keys(errors)[0] as keyof RegisterForm | undefined;
    // The first field to fix takes the focus; for the governorate that is its sheet.
    if (first === "province") { provinceField.current?.open(); return; }
    if (first) { inputs.current[first]?.focus(); return; }
    if (sharedSalesWeb && supervisor && !shownHolder?.ok) {
      inputs.current.code?.focus();
      return;
    }
    if (sending.current) return;
    sending.current = true;
    setBusy(true);
    setError("");
    setCleared(true);
    try {
      const problem = await onVerify(withGoogle);
      if (problem) setError(problem);
    } finally {
      sending.current = false;
      setBusy(false);
    }
  }
  return (
    <AuthFrame publicAuth title={supervisor ? "إنشاء حساب مشرفة" : "إنشاء حساب مسوّقة"}
      lead={supervisor ? "سجّلي بكود مديرة المبيعات وأنشئي فريقكِ الأول" : "انضمّي إلى فريقكِ في NatureCare"}
      subtitle={authSubtitle} alternate
      mark={<UserPlus size={30} color={color.brand} strokeWidth={1.9} accessibilityLabel="حساب جديد" />}>
      {/* A real form in the browser: the password manager saves the new account under her phone. */}
      <WebForm onSubmit={() => void submit()}>
        <WebFormSubmit fallback={() => void submit()}>{(send) => <>
            {sharedSalesWeb && <Segmented<RegistrationKind> label="نوع الحساب" value={kind} onChange={onKind} disabled={busy}
              options={[{ key: "marketer", label: "مسوّقة", testID: "register-marketer" },
                { key: "supervisor", label: "مشرفة فريق", testID: "register-supervisor" }]} />}
            {touched && Object.keys(problems).length > 0 && <Banner tone="warning" message="راجعي الحقول المعلّمة قبل إرسال طلب الانضمام." />}
            <Banner tone="info" message={supervisor
              ? "نرسل رمز تحقق إلى موبايلكِ قبل إنشاء الحساب. يصل طلبكِ بعدها إلى الإدارة، ولا تظهر الأسعار أو المحفظة أو فريقكِ قبل موافقتها." + (sharedSalesWeb ? " بعد التفعيل يمكنكِ ربط Google من حسابي." : "")
              : "نرسل رمز تحقق إلى موبايلكِ قبل إنشاء الحساب. بعد التسجيل يصل طلبكِ إلى مشرفة الفريق، وتظهر المنتجات والأسعار بعد موافقتها."} />
            {/* One column, the order the server reads; the gap leaves room for each field's focus glow. */}
            <View style={{ gap: space.lg + space.xs }}>
            <Field glow editable={!busy} label="الاسم الكامل" inputRef={(input) => { inputs.current.name = input ?? undefined; }} value={f.name} onChangeText={set("name")} error={problems.name} autoComplete="name" textContentType="name" maxLength={120}
              returnKeyType="next" submitBehavior="submit" onSubmitEditing={() => inputs.current.phone?.focus()} onBlur={left("name")} />
            <SyrianMobileField glow editable={!busy} label="رقم الموبايل" inputRef={(input) => { inputs.current.phone = input ?? undefined; }} value={f.phone} onChangeText={set("phone")} error={problems.phone} autoComplete={Platform.OS === "web" ? "username" : "tel"} textContentType="telephoneNumber" placeholder="09xx xxx xxx"
              returnKeyType="next" submitBehavior="submit" onSubmitEditing={() => inputs.current.password?.focus()} onBlur={left("phone")} />
            <ChoiceField ref={provinceField} labels={provinceLabels} items={provinceState === "ready" ? provinces : null} ordered={false}
              value={f.province} onChange={(id) => set("province")(id)} error={problems.province} minHeight={touch + 8} radius={corners.md}
              disabled={provinceState === "failed" || provinceState === "empty"} testID="register-province"
              notice={provinceState === "failed" ? <Banner tone="warning" message={loadError} action={{ title: "إعادة المحاولة", onPress: load }} />
                : provinceState === "empty" ? <Banner tone="info" message="لا توجد محافظات متاحة للتسجيل الآن. أعيدي المحاولة بعد قليل أو تواصلي مع مشرفة فريقكِ."
                  action={{ title: "إعادة المحاولة", onPress: load }} /> : null} />
            <Field glow editable={!busy} label="كلمة مرور NatureCare" hint="استخدميها للدخول برقم موبايلكِ." inputRef={(input) => { inputs.current.password = input ?? undefined; }} password value={f.password} onChangeText={set("password")} error={problems.password} autoComplete="new-password" textContentType="newPassword"
              returnKeyType="next" submitBehavior="submit" onSubmitEditing={() => inputs.current.confirm?.focus()} onBlur={left("password")} />
            <Field glow editable={!busy} label="تأكيد كلمة المرور" inputRef={(input) => { inputs.current.confirm = input ?? undefined; }} password value={f.confirm} onChangeText={set("confirm")} error={problems.confirm} autoComplete="new-password" textContentType="newPassword"
              returnKeyType="next" submitBehavior="submit" onSubmitEditing={() => inputs.current.code?.focus()} onBlur={left("confirm")} />
            {supervisor ? <>
              <Field glow editable={!busy} label="كود مديرة المبيعات" inputRef={(input) => { inputs.current.code = input ?? undefined; }} ltr value={f.code} onChangeText={set("code")} error={problems.code} autoCapitalize="characters" autoCorrect={false}
                hint="8 خانات أولها حرف لاتيني، تأخذينه من مديرة المبيعات أو نائبتها." maxLength={12} returnKeyType="next" submitBehavior="submit" onSubmitEditing={() => inputs.current.teamName?.focus()}
                onBlur={left("code")} testID="register-assignment-code" />
              {shownHolder && <Banner tone={shownHolder.ok ? "success" : "danger"} message={shownHolder.text}
                action={sharedSalesWeb && !shownHolder.ok ? { title: "إعادة التحقق", onPress: () => { setHolder(null); retryCheck(n => n + 1); } } : undefined} />}
              {sharedSalesWeb && wanted && !shownHolder && <Banner tone="info" message="جارٍ التحقق من الكود…" />}
              <Field glow editable={!busy} label="اسم فريقكِ الأول" inputRef={(input) => { inputs.current.teamName = input ?? undefined; }} value={f.teamName ?? ""} onChangeText={set("teamName")} error={problems.teamName} maxLength={120}
                returnKeyType="next" submitBehavior="submit" onSubmitEditing={() => inputs.current.teamCode?.focus()} onBlur={left("teamName")} testID="register-team-name" />
              <Field glow editable={!busy} label="كود انضمام الفريق" inputRef={(input) => { inputs.current.teamCode = input ?? undefined; }} ltr value={f.teamCode ?? ""} onChangeText={set("teamCode")} error={problems.teamCode}
                keyboardType="number-pad" hint="6 أرقام تعطينها لمسوّقاتكِ لينضممن إلى فريقكِ. يعمل بعد موافقة الإدارة." maxLength={6} returnKeyType="go" onSubmitEditing={send}
                onBlur={left("teamCode")} testID="register-team-code" />
            </> : (
              <Field glow editable={!busy} label="كود الفريق" inputRef={(input) => { inputs.current.code = input ?? undefined; }} ltr value={f.code} onChangeText={set("code")} error={problems.code} autoCapitalize="characters" autoCorrect={false} hint="تأخذينه من مشرفة فريقكِ." maxLength={24} returnKeyType="go" onSubmitEditing={send}
                onBlur={left("code")} />
            )}
            </View>
            {!!error && <Banner tone="danger" message={error} />}
            <AuthAction register loading={busy} busyLabel="جارٍ إرسال رمز التحقق…" onPress={send} />
            {googleEnabled && googleSignup && (
              <GoogleAuthButton title="إنشاء الحساب والمتابعة إلى Google" disabled={busy} onPress={() => void submit(true)} />
            )}
            <AuthLink publicAuth wide icon={ArrowRight} title="لديّ حساب — تسجيل الدخول" disabled={busy} onPress={onBack} />
        </>}</WebFormSubmit>
      </WebForm>
    </AuthFrame>
  );
}
