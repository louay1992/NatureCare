import React, { useEffect, useRef, useState } from "react";
import { AccessibilityInfo, Keyboard, View, useWindowDimensions } from "react-native";
import Animated, { runOnJS, useAnimatedStyle, useSharedValue, withTiming } from "react-native-reanimated";
import { timing, ease, ReduceMotion, useReducedMotionSetting } from "../design/motion";
import { AuthScreen } from "./AuthScreen";
import { RegisterScreen } from "./RegisterScreen";
import { AuthScene } from "./AuthFrame";
import {
  emptyAuthDrafts, registerFormOf, withLoginPassword, withLoginPhone, withRegisterField, withRegisterTouched, withoutPasswords,
  type RegisterRequest,
} from "./authDrafts";

/**
 * Turn the visible page at its edge; only the visible form can receive focus or submit.
 *
 * The page turned away is unmounted (so its fields, hardware-back listener and submit are gone), but what she typed
 * is not: the drafts, the sign-up request id and the province list live here, and AuthPages lives exactly as long as
 * the public auth flow. Sign-in, «مسوّقة جديدة؟» and back again finds her phone, name, province and code where she
 * left them (authDrafts.ts). None of it is ever written to storage.
 *
 * Only the glass card turns (owner's auth brief, 7 December 2026): the backdrop and the app's name are AuthScene's and
 * stay still, so the eye keeps its place. The card turns out on its vertical axis with perspective (230 ms), the face is
 * swapped near the edge, and it turns back in (350 ms); a screen reader hears the new title once the turn has ended.
 * The keyboard is put away first, and the card takes no touch while it turns. Reduced motion swaps the face at once.
 * On first arrival the card fades up 8 dp in 280 ms.
 */
export function AuthPages({ busy, error, environment, onLogin, onRegistered, onGoogle }: {
  busy: boolean; error: string; environment?: string;
  onLogin: (phone: string, password: string) => void;
  onGoogle?: () => void;
  onRegistered: (phone: string, password: string, withGoogle: boolean) => Promise<boolean>;
}) {
  const [register, setRegister] = useState(false);
  const registerRef = useRef(false);
  const [turning, setTurning] = useState(false);
  const [drafts, setDrafts] = useState(emptyAuthDrafts);
  // The sign-up idempotency id, filled by RegisterScreen on its first submit. It has to outlive the page: a retry
  // after a lost reply must reuse it even if she went to sign-in and came back in between.
  const registerRequest = useRef<RegisterRequest | null>(null);
  // Provinces cached across page turns, so a return to sign-up shows her chosen chip at once instead of loading again.
  const [provinces, setProvinces] = useState<{ id: string; name: string }[] | null>(null);
  const running = useRef(false);
  const phase = useSharedValue(0);
  const reduced = useReducedMotionSetting();
  const { width } = useWindowDimensions();
  const pageStyle = useAnimatedStyle(() => ({ opacity: 1 - Math.abs(phase.get()) * 0.25,
    transform: [{ perspective: Math.max(900,width*3) }, { rotateY: `${phase.get()*87}deg` }, { translateX: phase.get()*width*0.06 }] }));
  // The first arrival: the card fades up a few dp while the fields are already usable.
  const entry = useSharedValue(reduced ? 1 : 0);
  useEffect(() => { entry.set(withTiming(1,{duration:280,easing:ease,reduceMotion:ReduceMotion.System})); }, [entry]);
  const entryStyle = useAnimatedStyle(() => ({ opacity: entry.get(), transform: [{ translateY: (1 - entry.get()) * 8 }] }));
  const announce = (next: boolean) => AccessibilityInfo.announceForAccessibility(next ? "إنشاء حساب مسوّقة" : "تسجيل الدخول");
  function finish() { running.current = false; setTurning(false); announce(registerRef.current); }
  function reveal(next: boolean) {
    registerRef.current = next;
    setRegister(next);
    phase.set(next ? 1 : -1);
    phase.set(withTiming(0,{duration:350,easing:ease,reduceMotion:ReduceMotion.System},(done)=>{if(done) runOnJS(finish)();}));
  }
  function flip(next: boolean) {
    if (busy || running.current) return;
    Keyboard.dismiss();
    if (reduced) { registerRef.current = next; setRegister(next); announce(next); return; }
    running.current=true;setTurning(true);
    phase.set(withTiming(next ? -1 : 1,{duration:230,easing:ease,reduceMotion:ReduceMotion.System},(done)=>{if(done) runOnJS(reveal)(next);}));
  }
  // Once an account is created and signed in, the session screen takes over and unmounts this anyway; dropping the
  // passwords first means they do not outlive the step that needed them even for that last frame.
  async function registered(phone: string, password: string, withGoogle: boolean) {
    const ok = await onRegistered(phone, password, withGoogle);
    if (ok) setDrafts(withoutPasswords);
    return ok;
  }
  return <View style={{flex:1}} testID="auth-pages"><AuthScene subtitle="تطبيق المسوّقات">
    <Animated.View style={entryStyle}>
    <Animated.View style={[{backfaceVisibility:"hidden"},pageStyle]} pointerEvents={turning ? "none" : "auto"} accessibilityElementsHidden={turning} importantForAccessibility={turning ? "no-hide-descendants" : "auto"}>
      {register ? <RegisterScreen googleEnabled={!!onGoogle} onBack={()=>flip(false)} onRegistered={registered}
          form={registerFormOf(drafts)} touched={drafts.register.touched}
          onField={(key,value)=>setDrafts((d)=>withRegisterField(d,key,value))} onTouched={()=>setDrafts(withRegisterTouched)}
          requestRef={registerRequest} provinces={provinces} onProvinces={setProvinces} /> :
        <AuthScreen onRegister={()=>flip(true)} busy={busy} error={error} environment={environment} onLogin={onLogin} onGoogle={onGoogle}
          phone={drafts.phone} password={drafts.loginPassword}
          onPhone={(v)=>setDrafts((d)=>withLoginPhone(d,v))} onPassword={(v)=>setDrafts((d)=>withLoginPassword(d,v))} />}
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
