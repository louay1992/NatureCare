import React, { useEffect, useRef, useState } from "react";
import { AccessibilityInfo, Keyboard, Platform, View, useWindowDimensions } from "react-native";
import { Landing } from "@naturecare/ui";
import { landTiming } from "@naturecare/ui/src/landTiming";
import Animated, { useAnimatedStyle, useSharedValue, withTiming } from "react-native-reanimated";
import { timing, ease, ReduceMotion, useReducedMotionSetting } from "../design/motion";
import { AuthScreen, type AuthNotice } from "./AuthScreen";
import { randomUUID } from "expo-crypto";
import { RegisterScreen, prepareRegistration } from "./RegisterEntry";
import { forgetRegisterDraft, savedRegisterDraft } from "./registerDraftStore";
import { ForgotScreen, NewPasswordScreen } from "./ForgotPassword";
import { OtpScreen } from "./OtpScreen";
import { otp, type OtpRequest, type TransitionRoute } from "./otpService";
import { AuthScene, AuthLink, AuthFrame } from "./AuthFrame";
import { AuthAction } from "./AuthAction";
import { Banner, Txt } from "../design/kit";
import { firstScreen, channel, transitionEnabled } from "./transitionAccess";
import {
  changeRegistrationKind, emptyAuthDrafts, registerFormOf, registerRequestFor, withLoginPassword, withLoginPhone, withRegisterField, withRegisterTouched, withoutPasswords,
  type RegisterRequest,
} from "./authDrafts";
import { localPhone } from "./model";
import { service, ServerError } from "./api";
import { pageForward, registerPage, turnPhases, type AuthPage } from "./authTurn";
import { authPageHref, readsRegister, withSavedDraft } from "./web/registerDraft";
import { webBack } from "./web/history";
import { appVariant } from "./variant";
import { authSubtitle, sharedSalesWeb } from "./salesPlatform";
import type { RegistrationKind } from "./web/salesAccess";
import { assignmentCode, joiningCode } from "./supervisor/register";

const webPage = Platform.OS === "web" && typeof location !== "undefined";
const announcements: Record<AuthPage, string> = {
  smart: "تسجيل الدخول", "transition-otp": "تأكيد رقم موبايلكِ", choice: "متابعة", known: "تسجيل الدخول",
  login: "تسجيل الدخول", register: appVariant === "supervisor" ? "إنشاء حساب مشرفة" : "إنشاء حساب مسوّقة", "register-otp": "تأكيد رقم موبايلكِ",
  forgot: "نسيتِ كلمة المرور", "forgot-otp": "استعادة الدخول", "forgot-password": "كلمة مرور جديدة",
};
// A code accepted for a phone stays good for this long on the server (marketer-otp's ticket); a little less here, so a
// wrong team code fixed within it creates the account without a second code.
const TICKET_REUSE_MS = 13 * 60 * 1000;

/**
 * Turn the visible page at its edge; only the visible form can receive focus or submit.
 *
 * The faces (authTurn.ts): sign-in; sign-up and its code step; and «نسيتِ كلمة المرور؟» with its code step and the new
 * password (owner's request, 9 December 2026). Deeper into a journey turns forward, back toward sign-in turns back.
 *
 * The page turned away is unmounted (so its fields, hardware-back listener and submit are gone), but what she typed
 * is not: the drafts, the sign-up request id, the accepted code's ticket and the province list live here, and AuthPages
 * lives exactly as long as the public auth flow. Sign-in, «مسوّقة جديدة؟» and back again finds her phone, name, province
 * and code where she left them (authDrafts.ts). None of it is written to storage by this module; on the web only, the
 * sign-up fields that are not secret also wait in this tab's sessionStorage (web/registerDraft.ts, written by
 * RegisterScreen), so a reload or a discarded Safari tab seeds the drafts from them. Passwords are never stored.
 *
 * Sign-up: «إنشاء الحساب» checks the fields and sends a code (the server refuses a phone that already has an account);
 * the code step creates the account once the code is accepted, with the server's one-time ticket. A refusal of the
 * creation (a wrong team code) turns back to sign-up with its message; the ticket is reused for this phone for a while.
 *
 * Only the glass card turns (owner's auth brief, 7 December 2026): the backdrop and the app's name are AuthScene's and
 * stay still, so the eye keeps its place. The card turns out on its vertical axis with perspective (230 ms), the face is
 * swapped near the edge, and it turns back in (350 ms); a screen reader hears the new title once the turn has ended.
 * The keyboard is put away first, and the card takes no touch while it turns out (the new face takes touches as it turns
 * in). Reduced motion swaps the face with a short cross-fade.
 * On first arrival the card fades up 8 dp in 280 ms.
 */
export function AuthPages({ busy, error, notice, googleOpening, googlePending, environment, onLogin, onRegistered, onReset, onGoogle }: {
  busy: boolean; error: string; notice?: AuthNotice | null; googleOpening?: boolean; googlePending?: boolean; environment?: string;
  onLogin: (phone: string, password: string) => void;
  onGoogle?: () => void;
  /** Signs her in after sign-up; `ticket` lets that session count as verified by the same code. */
  onRegistered: (phone: string, password: string, withGoogle: boolean, ticket: string) => Promise<boolean>;
  /** Signs her in with the new password after a reset. */
  onReset: (phone: string, password: string, ticket: string, existing?: boolean) => Promise<boolean>;
}) {
  // Web: the address names the registration page (?auth=register), so a reload or a discarded Safari tab reopens it.
  const [page, setPage] = useState<AuthPage>(() => (webPage && readsRegister(location.search) ? "register" : "login"));
  const pageRef = useRef(page);
  const register = registerPage(page);
  const [mode, setMode] = useState<boolean | null>(null);
  const trial = useRef<string | undefined>(undefined);
  const [route, setRoute] = useState<TransitionRoute | null>(null);
  const pending = useRef(false);
  const [working, setWorking] = useState(false);
  const [problem, setProblem] = useState("");
  const [preview] = useState(() => webPage ? new URLSearchParams(location.search).get("loginPreview") : null);
  const previewOnly = preview === "smart" || preview === "ordinary";
  useEffect(() => {
    const controller = new AbortController();
    const apply = (enabled: boolean, smart: boolean) => {
      if (controller.signal.aborted) return;
      controller.abort();
      if (smart && pageRef.current === "login") {
        pageRef.current = "smart";
        setPage("smart");
      }
      setMode(enabled);
    };
    if (previewOnly) { apply(false, preview === "smart"); return; }
    const timer = setTimeout(() => apply(false, false), 1800);
    void firstScreen(controller.signal).then(result => apply(result.enabled, result.smart), () => apply(false, false));
    return () => { clearTimeout(timer); controller.abort(); };
  }, [preview, previewOnly]);
  React.useEffect(() => {
    if (webPage) webBack()?.setUrl(authPageHref(location.href, register));
  }, [register]);
  // Leaving the sign-in pages (registered, pending or signed in) drops the name, so signing out opens the login page.
  React.useEffect(() => () => {
    if (webPage) webBack()?.setUrl(authPageHref(location.href, false));
  }, []);
  const [turning, setTurning] = useState(false);
  const [saved] = useState(() => webPage ? savedRegisterDraft() : null);
  const [kind, setKind] = useState<RegistrationKind>(() => sharedSalesWeb && saved?.kind ? saved.kind : appVariant);
  const registeringSupervisor = kind === "supervisor";
  const [drafts, setDrafts] = useState(() => withSavedDraft(emptyAuthDrafts(), saved));
  // The sign-up idempotency id: a retry after a lost reply must reuse it even if she went to sign-in and came back.
  const registerRequest = useRef<RegisterRequest | null>(null);
  // Provinces cached across page turns, so a return to sign-up shows her chosen chip at once instead of loading again.
  const [provinces, setProvinces] = useState<{ id: string; name: string }[] | null>(null);
  // The code steps: the challenge the page before asked for, and the ticket of an accepted code.
  const [challenge, setChallenge] = useState<OtpRequest | null>(null);
  const ticket = useRef<{ purpose: "register" | "reset"; phone: string; value: string; at: number } | null>(null);
  const withGoogle = useRef(false);
  const [creating, setCreating] = useState(false);
  const [createError, setCreateError] = useState("");
  const [registerError, setRegisterError] = useState("");
  function chooseKind(next: RegistrationKind) {
    if (!sharedSalesWeb || next === kind || creating || turning) return;
    registerRequest.current = null;
    if (route?.step !== "new") ticket.current = null;
    withGoogle.current = false;
    setChallenge(null);
    setCreateError("");
    setRegisterError("");
    setDrafts(changeRegistrationKind);
    setKind(next);
  }
  const running = useRef(false);
  const phase = useSharedValue(0);
  const reduced = useReducedMotionSetting();
  const { width } = useWindowDimensions();
  const pageStyle = useAnimatedStyle(() => ({ opacity: 1 - Math.abs(phase.get()) * 0.25,
    transform: [{ perspective: Math.max(900,width*3) }, { rotateY: `${phase.get()*87}deg` }, { translateX: phase.get()*width*0.06 }] }));
  // The first arrival: the card fades up a few dp while the fields are already usable.
  const entry = useSharedValue(reduced ? 1 : 0);
  useEffect(() => { if (mode !== null) entry.set(withTiming(1,{duration:280,easing:ease,reduceMotion:ReduceMotion.System})); }, [entry, mode]);
  const entryStyle = useAnimatedStyle(() => ({ opacity: entry.get(), transform: [{ translateY: (1 - entry.get()) * 8 }] }));
  const announce = (next: AuthPage) => AccessibilityInfo.announceForAccessibility(next === "register" && registeringSupervisor ? "إنشاء حساب مشرفة" : announcements[next]);
  function finish() { running.current = false; setTurning(false); announce(pageRef.current); }
  // The half of the turn in progress; the next one takes over from it. The new page, and her touches, come even if the
  // end of a half is never told.
  const half = useRef<(() => void) | null>(null);
  useEffect(() => () => half.current?.(), []);
  function reveal(next: AuthPage, forward: boolean) {
    pageRef.current = next;
    // The new page takes touches as soon as it starts turning in, and a tap on it turns it back from where it is
    // (withTiming starts from the current phase; this turn's end is then dropped).
    running.current = false; setTurning(false);
    setPage(next);
    phase.set(turnPhases(forward).enter);
    half.current = landTiming(phase, 0, {duration:350,easing:ease,reduceMotion:ReduceMotion.System}, finish);
  }
  function flip(next: AuthPage) {
    if (running.current || next === pageRef.current) return;
    if (next === "register") prepareRegistration();
    Keyboard.dismiss();
    const forward = pageForward(pageRef.current, next);
    if (reduced) { pageRef.current = next; setPage(next); announce(next); return; }
    running.current=true;setTurning(true);
    half.current?.();
    half.current = landTiming(phase, turnPhases(forward).leave, {duration:230,easing:ease,reduceMotion:ReduceMotion.System}, () => reveal(next, forward));
  }
  const fresh = (purpose: "register" | "reset", phone: string) => {
    const t = ticket.current;
    return t && t.purpose === purpose && t.phone === phone && Date.now() - t.at < TICKET_REUSE_MS ? t.value : null;
  };

  // Sign-up: the fields are fine; send the code (or create at once with a code already accepted for this phone).
  async function verifyRegistration(google: boolean): Promise<string | null> {
    withGoogle.current = google;
    setRegisterError("");
    const phone = localPhone(drafts.phone);
    const kept = fresh("register", phone);
    if (kept) { const problem = await createAccount(kept); return problem; }
    try {
      setChallenge(await otp.start("register", phone));
      setCreateError("");
      flip("register-otp");
      return null;
    } catch (e) {
      return (e as Error).message;
    }
  }
  // The account itself, once the code is accepted. A refusal of the details turns back to sign-up with its message.
  async function createAccount(value: string): Promise<string | null> {
    const f = registerFormOf(drafts);
    const phone = localPhone(f.phone);
    ticket.current = { purpose: "register", phone, value, at: ticket.current?.value === value ? ticket.current.at : Date.now() };
    setCreating(true); setCreateError("");
    const google = withGoogle.current;
    const details = { code: registeringSupervisor ? assignmentCode(f.code) : f.code.trim().toUpperCase(), name: f.name.trim(), phone, province: f.province,
      password: f.password, withGoogle: google,
      ...(registeringSupervisor ? { teamName: (f.teamName ?? "").trim().replace(/\s+/g, " "), teamCode: joiningCode(f.teamCode ?? "") } : {}) };
    try {
      registerRequest.current = registerRequestFor(registerRequest.current, details, randomUUID);
      await service.register({
        request: registerRequest.current.id, code: details.code, name: details.name, phone, province_id: f.province, password: f.password,
        otp_ticket: value, ...(google ? { with_google: true } : {}),
        ...(registeringSupervisor ? { kind: "supervisor" as const, team_name: details.teamName, team_code: details.teamCode } : {}),
      });
      forgetRegisterDraft();
      const ok = await onRegistered(phone, f.password, google, value);
      if (ok) { setDrafts(withoutPasswords); return null; }
      const problem = "تم إنشاء حسابكِ. تعذّر تسجيل الدخول؛ ادخلي برقم موبايلكِ وكلمة المرور.";
      setCreateError(problem);
      return problem;
    } catch (e) {
      const message = (e as Error).message;
      // A refusal (wrong code, existing account) is final for this attempt; a network failure keeps the same id.
      if (e instanceof ServerError && e.definitive) {
        registerRequest.current = null;
        if (pageRef.current === "register-otp") { setRegisterError(message); flip("register"); }
      } else setCreateError(message);
      return message;
    } finally {
      setCreating(false);
    }
  }
  // «نسيتِ كلمة المرور؟»: the phone has an account; send the code.
  async function sendReset(phone: string): Promise<string | null> {
    try {
      setChallenge(await otp.start("reset", phone));
      flip("forgot-otp");
      return null;
    } catch (e) {
      return (e as Error).message;
    }
  }
  async function saveReset(password: string): Promise<string | null> {
    const t = ticket.current;
    if (!t || t.purpose !== "reset") { flip("forgot"); return "انتهت خطوة التحقق. أعيدي إرسال الرمز."; }
    try {
      await otp.reset(t.value, password);
    } catch (e) {
      return (e as Error).message;
    }
    setDrafts((d) => withLoginPassword(d, ""));
    const ok = await onReset(t.phone, password, t.value);
    return ok ? null : "تم حفظ كلمة المرور. تعذّر الدخول الآن؛ ادخلي بها من صفحة تسجيل الدخول.";
  }

  const resetPhone = localPhone(drafts.phone);
  function switchPage(next: AuthPage) {
    if (pending.current || busy || running.current) return;
    ticket.current = null;
    setRoute(null); setProblem(""); setChallenge(null);
    setDrafts(d => withLoginPassword(d, ""));
    flip(next);
  }
  async function step(action: () => Promise<void>) {
    if (pending.current || running.current || busy || previewOnly) return;
    pending.current = true;
    setWorking(true); setProblem("");
    try { await action(); }
    catch (e) {
      if ((e as { code?: string }).code === "mode_off") { setMode(false); flip("login"); }
      setProblem((e as Error).message);
    } finally { pending.current = false; setWorking(false); }
  }
  function begin(phone: string) {
    void step(async () => {
      const result = await otp.transition(phone, channel, trial.current);
      setChallenge(result); setDrafts(d => withLoginPhone(d, phone));
      flip("transition-otp");
    });
  }
  function identify(value: string) {
    void step(async () => {
      const result = await otp.route(value);
      ticket.current = { purpose: result.step === "new" ? "register" : "reset", value, phone: resetPhone, at: Date.now() };
      setRoute(result);
      flip(result.step === "activate" ? "forgot-password" : result.step === "password" ? "known" : "choice");
    });
  }
  function sendHelp() {
    void step(async () => {
      const proof = ticket.current;
      if (!proof) return;
      setRoute(await otp.route(proof.value, true));
      ticket.current = null;
    });
  }
  const known = page === "known";
  const welcome = route?.step === "activate" ? [route.name, route.team,
    route.role === "marketer" ? "مسوّقة" : route.role === "supervisor" ? "مشرفة فريق" : "إدارة المبيعات"].filter(Boolean).join(" · ") : undefined;
  const trialMode = async (proof: string) => {
    if (pending.current || busy || running.current || !await transitionEnabled(proof).catch(() => false) ||
        pending.current || running.current || pageRef.current !== "login") return false;
    trial.current = proof;
    setMode(true); switchPage("smart");
    return true;
  };
  if (mode === null) return <AuthScene subtitle={authSubtitle}><View /></AuthScene>;
  return <View style={{flex:1}} testID="auth-pages"><AuthScene subtitle={authSubtitle} page={page} onTrial={!previewOnly && page === "login" ? trialMode : undefined}>
    <Animated.View style={entryStyle}>
    <Animated.View testID="auth-turn" style={[{backfaceVisibility:"hidden"},pageStyle]} pointerEvents={turning ? "none" : "auto"} accessibilityElementsHidden={turning} importantForAccessibility={turning ? "no-hide-descendants" : "auto"}>
      {/* Reduced motion swaps the page without the turn, as a short cross-fade so the change is still seen. */}
      <Landing key={page} testID="auth-page" ms={160} play={reduced} gentle>
      {previewOnly ? <View pointerEvents="none" accessibilityElementsHidden><AuthScreen smart={preview === "smart"}
          busy={false} error="" onLogin={() => {}} onGoogle={onGoogle ? () => {} : undefined}
          onSwitch={preview === "smart" ? () => {} : undefined} onHelp={preview === "smart" ? () => {} : undefined}
          onForgot={preview === "ordinary" ? () => {} : undefined} onRegister={preview === "ordinary" ? () => {} : undefined} /></View>
      : page === "smart" || known ? <AuthScreen smart={!known} known={known} busy={busy || working} error={problem || error}
          notice={notice} environment={environment} googleOpening={googleOpening} googlePending={!known && googlePending}
          onGoogle={!known ? onGoogle : undefined} onSwitch={() => switchPage(known ? "smart" : "login")}
          onForgot={known ? () => flip("forgot-password") : undefined}
          onHelp={!known ? () => { setRoute(null); setProblem(""); flip("choice"); } : undefined}
          onLogin={known ? (phone, password) => {
            const proof = fresh("reset", phone);
            if (proof) void onReset(phone, password, proof, true);
            else onLogin(phone, password);
          } : begin}
          phone={drafts.phone} password={drafts.loginPassword}
          onPhone={v => setDrafts(d => withLoginPhone(d, v))} onPassword={v => setDrafts(d => withLoginPassword(d, v))} />
      : page === "transition-otp" ? <OtpScreen purpose="transition" phone={resetPhone} initial={challenge}
          onContinue={({ ticket: value }) => { if (value) identify(value); }} continueBusy={working} continueError={problem}
          backLabel="تعديل الرقم" onBack={() => switchPage("smart")} />
      : page === "choice" ? <AuthFrame publicAuth title={route?.step === "sent" ? "وصل طلبكِ للإدارة" :
          route?.step === "new" ? "أول مرة معنا؟" : "مساعدة في الدخول"} subtitle={authSubtitle} alternate
          lead={route?.step === "new" ? "إذا كان عندكِ حساب قديم، اطلبي مراجعته قبل إنشاء حساب جديد." :
            route?.step === "sent" ? "سيراجع الفريق رقمكِ المؤكّد. لا تشاركي رمز التحقق مع أي شخص." :
            route?.step === "other" ? "هذا التطبيق للمشرفات. افتحي تطبيق المسوّقة أو الويب الموحّد." :
            "إذا تغيّر رقمكِ، تواصلي مع مشرفتكِ أو الإدارة للتحقق من ملكيتكِ للحساب."}>
          {route?.step === "new" && <AuthAction loading={false} onPress={() => { if (!working) flip("register"); }} label="إنشاء حساب جديد" />}
          {!!problem && <Banner tone="danger" message={problem} />}
          {route && route.step !== "sent" && <AuthLink publicAuth wide disabled={working}
            title={working ? "جارٍ إرسال الطلب…" : "عندي حساب سابق · طلب مراجعة"} onPress={sendHelp} />}
          {!route && <Txt kind="small" tone="soft">لا ترسلي كلمة المرور أو رمز التحقق لأحد.</Txt>}
          <AuthLink publicAuth disabled={working} title="العودة لتسجيل الدخول" onPress={() => switchPage("smart")} />
        </AuthFrame>
      : page === "register" ? <RegisterScreen key={kind} kind={kind} onKind={chooseKind}
          googleEnabled={!!onGoogle && !(sharedSalesWeb && registeringSupervisor)} onBack={()=>route?.step === "new" ? switchPage("smart") : flip("login")} onVerify={verifyRegistration} serverError={registerError}
          form={registerFormOf(drafts)} touched={drafts.register.touched}
          onField={(key,value)=>setDrafts((d)=>withRegisterField(d,key,value))} onTouched={()=>setDrafts(withRegisterTouched)}
          provinces={provinces} onProvinces={setProvinces} />
      : page === "register-otp" ? <OtpScreen purpose="register" phone={localPhone(drafts.phone)} initial={challenge}
          onContinue={({ ticket: value }) => { if (value) void createAccount(value); }} continueBusy={creating} continueError={createError}
          backLabel="تعديل بيانات التسجيل" onBack={()=>flip("register")} />
      : page === "forgot" ? <ForgotScreen phone={drafts.phone} onPhone={(v)=>setDrafts((d)=>withLoginPhone(d,v))} onSend={sendReset} onBack={()=>flip("login")} />
      : page === "forgot-otp" ? <OtpScreen purpose="reset" phone={resetPhone} initial={challenge}
          onContinue={({ ticket: value }) => { if (value) { ticket.current = { purpose: "reset", phone: resetPhone, value, at: Date.now() }; flip("forgot-password"); } }}
          backLabel="تغيير الرقم" onBack={()=>flip("forgot")} />
      : page === "forgot-password" ? <NewPasswordScreen welcome={welcome} phone={resetPhone} onSave={saveReset} onBack={()=>switchPage(route ? "smart" : "login")} />
      : <AuthScreen onRegister={()=>{ if (!busy) flip("register"); }} onSwitch={mode ? () => switchPage("smart") : undefined} onForgot={()=>{ if (!busy) flip("forgot"); }} busy={busy} error={error} notice={problem ? { tone: "info", message: problem } : notice} googleOpening={googleOpening} googlePending={googlePending} environment={environment} onLogin={(phone, password) => { setProblem(""); onLogin(phone, password); }} onGoogle={onGoogle}
          phone={drafts.phone} password={drafts.loginPassword}
          onPhone={(v)=>setDrafts((d)=>withLoginPhone(d,v))} onPassword={(v)=>setDrafts((d)=>withLoginPassword(d,v))} />}
      </Landing>
    </Animated.View>
    </Animated.View>
  </AuthScene></View>;
}
export function SessionEntry({ children }: {children:React.ReactNode}) {
  const progress=useSharedValue(0);
  React.useEffect(()=>{progress.set(timing(1,520));},[progress]);
  const style=useAnimatedStyle(()=>({opacity:progress.get(),transform:[{translateY:(1-progress.get())*18},{scale:0.975+progress.get()*0.025}]}));
  return <Animated.View style={[{flex:1},style]} testID="session-entry">{children}</Animated.View>;
}
