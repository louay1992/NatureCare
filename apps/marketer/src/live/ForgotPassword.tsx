import { authSubtitle, sharedSalesWeb } from "./salesPlatform";
import React, { useEffect, useEffectEvent, useRef, useState } from "react";
import { BackHandler, Platform, View, type TextInput } from "react-native";
import { ArrowRight, KeyRound, LockKeyhole, Smartphone } from "lucide-react-native";
import { WebForm, WebFormSubmit } from "@naturecare/ui";
import { Banner, Field, Txt } from "../design/kit";
import { usePalette } from "../design/Theme";
import { space } from "../design/tokens";
import { localPhone, phoneProblem } from "./model";
import { SyrianMobileField } from "./SyrianMobileField";
import { AuthAction } from "./AuthAction";
import { AuthFrame, AuthLink } from "./AuthFrame";

/*
 * «نسيتِ كلمة المرور؟» (owner's request, 9 December 2026): her phone → a code to it (OtpScreen, purpose reset) → a new
 * password, then she is signed in with it. Every other session of hers ends on the server. Faces of the sign-in card,
 * turned by AuthPages; Android back returns one face.
 */
function useBack(onBack: () => void, busy: () => boolean) {
  const back = useEffectEvent(() => { if (!busy()) onBack(); });
  useEffect(() => {
    const h = BackHandler.addEventListener("hardwareBackPress", () => { back(); return true; });
    return () => h.remove();
  }, []);
}

export function ForgotScreen({ phone, onPhone, onSend, onBack }: {
  phone: string;
  onPhone: (phone: string) => void;
  /** Sends the code and turns to the code step; resolves to an error to show here. */
  onSend: (phone: string) => Promise<string | null>;
  onBack: () => void;
}) {
  const color = usePalette();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [left, setLeft] = useState(false);
  const [touched, setTouched] = useState(false);
  const sending = useRef(false);
  useBack(onBack, () => sending.current);
  const problem = phoneProblem(phone, { allowLegacyPrefix: true });
  const shown = (touched || (left && !!phone)) ? problem ?? "" : "";
  const submit = async () => {
    setTouched(true);
    if (problem || sending.current) return;
    sending.current = true; setBusy(true); setError("");
    try {
      const failure = await onSend(localPhone(phone));
      if (failure) setError(failure);
    } finally {
      sending.current = false; setBusy(false);
    }
  };
  return (
    <AuthFrame publicAuth title="نسيتِ كلمة المرور؟" lead="نرسل رمزًا إلى موبايلكِ لتختاري كلمة جديدة" subtitle={authSubtitle} alternate
      mark={<KeyRound size={30} color={color.brand} strokeWidth={1.9} accessibilityLabel="استعادة الدخول" />}>
      <WebForm onSubmit={() => void submit()}>
        <WebFormSubmit fallback={() => void submit()}>{(send) => <View style={{ gap: space.lg }} testID="forgot-screen">
          <SyrianMobileField allowLegacyPrefix label="رقم الموبايل" icon={Smartphone} glow value={phone} onChangeText={(v) => { onPhone(v); setError(""); }} error={shown}
            keyboardType="phone-pad" autoComplete={Platform.OS === "web" ? "username" : "tel"} textContentType="telephoneNumber" placeholder="09xx xxx xxx"
            returnKeyType="go" onSubmitEditing={send} onBlur={() => setLeft(true)} editable={!busy} />
          {!!error && <Banner tone="danger" message={error} />}
          <AuthAction loading={busy} label="إرسال رمز التحقق" busyLabel="جارٍ إرسال الرمز…" onPress={send} testID="forgot-send" />
          <Txt kind="caption" tone="soft" style={{ textAlign: "center" }}>{sharedSalesWeb ? "إذا تعذّرت الاستعادة، تواصلي مع الإدارة." : "يمكن لمشرفة فريقكِ أو الإدارة أيضًا إعادة تعيين كلمة المرور."}</Txt>
          <AuthLink publicAuth wide icon={ArrowRight} title="العودة لتسجيل الدخول" disabled={busy} onPress={onBack} />
        </View>}</WebFormSubmit>
      </WebForm>
    </AuthFrame>
  );
}

export function NewPasswordScreen({ phone, onSave, onBack, welcome }: {
  welcome?: string;
  phone: string;
  /** Saves the password and signs her in; resolves to an error to show here. */
  onSave: (password: string) => Promise<string | null>;
  onBack: () => void;
}) {
  const color = usePalette();
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [touched, setTouched] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const saving = useRef(false);
  const confirmInput = useRef<React.ComponentRef<typeof TextInput>>(null);
  useBack(onBack, () => saving.current);
  const pError = touched && password.length < 8 ? "كلمة المرور 8 أحرف على الأقل." : "";
  const cError = touched && !pError && confirm !== password ? "كلمتا المرور غير متطابقتين." : "";
  const save = async () => {
    setTouched(true);
    if (password.length < 8 || confirm !== password || saving.current) return;
    saving.current = true; setBusy(true); setError("");
    try {
      const failure = await onSave(password);
      if (failure) setError(failure);
    } finally {
      saving.current = false; setBusy(false);
    }
  };
  return (
    <AuthFrame publicAuth title={welcome ? "أهلاً بعودتكِ" : "كلمة مرور جديدة"} lead={welcome || "اختاري كلمة تتذكرينها ولا يعرفها غيركِ"} subtitle={authSubtitle} alternate
      mark={<LockKeyhole size={30} color={color.brand} strokeWidth={1.9} accessibilityLabel="كلمة مرور جديدة" />}>
      {/* The browser saves the new password under her phone, the name she signs in with. */}
      <WebForm onSubmit={() => void save()} username={Platform.OS === "web" ? phone : undefined}>
        <WebFormSubmit fallback={() => void save()}>{(send) => <View style={{ gap: space.lg }} testID="new-password-screen">
          <Field label="كلمة المرور الجديدة" icon={LockKeyhole} glow password value={password} onChangeText={(v) => { setPassword(v); setError(""); }} error={pError}
            autoComplete="new-password" textContentType="newPassword" returnKeyType="next" submitBehavior="submit" editable={!busy}
            onSubmitEditing={() => confirmInput.current?.focus()} hint="8 أحرف على الأقل." />
          <Field label="تأكيد كلمة المرور" icon={LockKeyhole} glow inputRef={confirmInput} password value={confirm} onChangeText={(v) => { setConfirm(v); setError(""); }} error={cError}
            autoComplete="new-password" textContentType="newPassword" returnKeyType="go" onSubmitEditing={send} editable={!busy} />
          {!!error && <Banner tone="danger" message={error} />}
          <AuthAction loading={busy} label="حفظ والدخول" busyLabel="جارٍ حفظ كلمة المرور…" onPress={send} testID="new-password-save" />
          <Txt kind="caption" tone="soft" style={{ textAlign: "center" }}>{welcome ? "اختاري كلمة مرور جديدة. ما بتحتاجي كلمة مروركِ القديمة." : "سنخرجكِ من أي جهاز آخر دخلتِ منه بالكلمة القديمة."}</Txt>
          <AuthLink publicAuth title="إلغاء والعودة لتسجيل الدخول" disabled={busy} onPress={onBack} />
        </View>}</WebFormSubmit>
      </WebForm>
    </AuthFrame>
  );
}
