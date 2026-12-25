// Signing in from a seller's store (A01): her phone, the code sent to it (WhatsApp first, then SMS), and her name the first
// time. A wrong code says how many tries are left; the code can be sent again after its wait. The store she is in is named
// from the first line, so she knows which seller her account will follow.
import React, { useEffect, useRef, useState } from "react";
import { ScrollView, View } from "react-native";
import { OtpField, type OtpPhase } from "@naturecare/ui/src/OtpField";
import { useUITheme } from "@naturecare/ui/src/theme";
import { duration } from "@naturecare/ui/src/motion";
import { ScreenTransition } from "@naturecare/ui/src/ScreenTransition";
import { AccountError, openSession, resendCode, startSignIn, verifyCode, type Challenge } from "./account";
import { syrianMobile } from "./checkout";
import { Field, Sheet } from "./form";
import { PrimaryButton, Press, T } from "./ui";

type Step = { kind: "phone" } | { kind: "code"; challenge: Challenge } | { kind: "name"; ticket: string };

export function SignInSheet({ open, close, storeName, done }: {
  /** The store she signs in from; none from «طلباتي» or an order's link. */
  open: boolean; close: () => void; storeName?: string; done: () => Promise<void> | void;
}) {
  const theme = useUITheme();
  const [step, setStep] = useState<Step>({ kind: "phone" });
  const [phone, setPhone] = useState("");
  const [code, setCode] = useState("");
  const [name, setName] = useState("");
  const [phase, setPhase] = useState<OtpPhase>("entry");
  const [failure, setFailure] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [wait, setWait] = useState(0);
  // The steps move like screens (right-to-left): on to the code and the name from the left, back to the number from the
  // right. A new code for the same step does not move.
  const order = { phone: 0, code: 1, name: 2 } as const;
  const [shownStep, setShownStep] = useState(step.kind);
  const [stepMove, setStepMove] = useState<"forward" | "back">("forward");
  // Closing keeps the step on screen while the sheet sinks (it stays mounted through its exit), so nothing slides under
  // it. The next opening starts afresh at the number (the phone she typed stays, for a second try), in place: the step is
  // already shown as the number, and a fresh step view (`visit`) has no entrance even if the sheet reopens mid-exit.
  const [openedFor, setOpenedFor] = useState(open);
  const [visit, setVisit] = useState(0);
  if (open !== openedFor) {
    setOpenedFor(open);
    if (open) { setStep({ kind: "phone" }); setShownStep("phone"); setVisit((v) => v + 1); setCode(""); setError(null); setPhase("entry"); }
  }
  if (shownStep !== step.kind) { setStepMove(order[step.kind] > order[shownStep] ? "forward" : "back"); setShownStep(step.kind); }
  const ticket = useRef<string | null>(null);

  useEffect(() => {
    if (wait <= 0) return;
    const timer = setTimeout(() => setWait((w) => w - 1), 1000);
    return () => clearTimeout(timer);
  }, [wait]);
  const fail = (e: unknown) => setError(e instanceof Error ? e.message : String(e));
  const send = async () => {
    const local = syrianMobile(phone);
    if (!local) { setError("اكتب رقم موبايل سوري، مثل 0944123456."); return; }
    setBusy(true); setError(null);
    try {
      const challenge = await startSignIn(local);
      setStep({ kind: "code", challenge }); setWait(challenge.resend_in ?? 60);
    } catch (e) { fail(e); } finally { setBusy(false); }
  };
  const finish = async (spent: string, withName?: string) => {
    try {
      await openSession(spent, withName);
      await done();
      close();
    } catch (e) {
      if (e instanceof AccountError && e.code === "name") { setStep({ kind: "name", ticket: spent }); return; }
      fail(e);
    }
  };
  const check = async (typed: string) => {
    if (step.kind !== "code") return;
    setPhase("checking"); setError(null);
    try {
      ticket.current = await verifyCode(step.challenge.challenge, typed);
      setPhase("solved");
    } catch (e) {
      setPhase("error"); setFailure((n) => n + 1); fail(e);
    }
  };

  return (
    <Sheet open={open} close={close} title="الدخول برقم موبايلك" testID="sign-in">
      <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ gap: 14 }}>
        <T size={14} color={theme.inkSoft}>{storeName ? `تتابع طلبك مع ${storeName}.` : "ادخل لترى طلباتك وتتابعها."} نرسل لك رمزاً عبر واتساب أو رسالة نصية، ولا نشارك رقمك مع أحد.</T>
        <ScreenTransition key={visit} kind={stepMove} transitionKey={step.kind} fill={false} initial={false} duration={duration.enter}>
        <View style={{ gap: 14 }}>
        {step.kind === "phone" && <>
          <Field label="رقم الموبايل" value={phone} onChange={(v) => { setPhone(v); setError(null); }} testID="sign-in-phone"
            keyboardType="phone-pad" inputMode="tel" autoComplete="tel" textContentType="telephoneNumber" placeholder="09XXXXXXXX"
            onSubmitEditing={send} returnKeyType="send" error={error ?? undefined} />
          <PrimaryButton label={busy ? "جارٍ الإرسال…" : "أرسل الرمز"} onPress={send} disabled={busy || !phone.trim()} testID="sign-in-send" />
        </>}
        {step.kind === "code" && <>
          <T size={14}>أرسلنا رمزاً من ٦ أرقام عبر {step.challenge.channel === "whatsapp" ? "واتساب" : "رسالة نصية"} إلى {step.challenge.phone}.</T>
          {!!step.challenge.demo_code && <View style={{ backgroundColor: theme.goldSoft, borderRadius: theme.radius.md, padding: 10 }} testID="sign-in-demo">
            <T size={13} bold color={theme.goldInk} center>رمز المعاينة التجريبي: {step.challenge.demo_code}</T>
          </View>}
          <OtpField value={code} onChange={setCode} onComplete={check} phase={phase} failure={failure} autoFocus
            onCleared={() => { setCode(""); setPhase("entry"); }} label="رمز التحقق المكوّن من 6 أرقام" testID="sign-in-code"
            onSolved={() => { if (ticket.current) void finish(ticket.current); }} />
          {!!error && <T size={13} color={theme.danger} accessibilityLiveRegion="polite" testID="sign-in-error">{error}</T>}
          <View style={{ flexDirection: "row-reverse", justifyContent: "space-between", gap: 12 }}>
            <Press label="تغيير الرقم" onPress={() => { setStep({ kind: "phone" }); setCode(""); setError(null); }}>
              <T size={14} bold color={theme.brand}>تغيير الرقم</T>
            </Press>
            <Press label="أرسل الرمز مجدداً" disabled={wait > 0} testID="sign-in-resend"
              onPress={async () => { try { const c = await resendCode(step.challenge.challenge); setStep({ kind: "code", challenge: { ...step.challenge, ...c } }); setWait(c.resend_in ?? 60); } catch (e) { fail(e); } }}>
              <T size={14} bold color={wait > 0 ? theme.inkSoft : theme.brand}>{wait > 0 ? `إعادة الإرسال بعد ${wait} ث` : "أرسل الرمز مجدداً"}</T>
            </Press>
          </View>
        </>}
        {step.kind === "name" && <>
          <T size={14}>أهلاً بك في NatureCare. بماذا نناديك؟</T>
          <Field label="الاسم" value={name} onChange={setName} testID="sign-in-name" autoComplete="name" textContentType="name"
            onSubmitEditing={() => void finish(step.ticket, name)} returnKeyType="done" error={error ?? undefined} />
          <PrimaryButton label="متابعة" onPress={() => void finish(step.ticket, name)} disabled={name.trim().length < 2} testID="sign-in-name-done" />
        </>}
        </View>
        </ScreenTransition>
      </ScrollView>
    </Sheet>
  );
}
