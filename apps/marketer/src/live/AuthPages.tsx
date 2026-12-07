import React, { useRef, useState } from "react";
import { Keyboard, Platform, View, useWindowDimensions } from "react-native";
import Animated, { runOnJS, useAnimatedStyle, useReducedMotion, useSharedValue, withTiming } from "react-native-reanimated";
import { timing, ease, ReduceMotion } from "../design/motion";
import { AuthScreen, type AuthNotice } from "./AuthScreen";
import { RegisterScreen } from "./RegisterScreen";
import { turnPhases } from "./authTurn";
import { authPageHref, readsRegister } from "./web/registerDraft";
import { webBack } from "./web/history";

const webPage = Platform.OS === "web" && typeof location !== "undefined";

/** Turn the visible page at its edge; only the visible form can receive focus or submit. */
export function AuthPages({ busy, error, notice, googleOpening, environment, onLogin, onRegistered, onGoogle }: {
  busy: boolean; error: string; notice?: AuthNotice | null; googleOpening?: boolean; environment?: string;
  onLogin: (phone: string, password: string) => void;
  onGoogle?: () => void;
  onRegistered: (phone: string, password: string, withGoogle: boolean) => Promise<boolean>;
}) {
  // Web: the address names the registration page (?auth=register), so a reload or a discarded Safari tab reopens it.
  const [register, setRegister] = useState(() => webPage && readsRegister(location.search));
  React.useEffect(() => {
    if (webPage) webBack()?.setUrl(authPageHref(location.href, register));
  }, [register]);
  // Leaving the sign-in pages (registered, pending or signed in) drops the name, so signing out opens the login page.
  React.useEffect(() => () => {
    if (webPage) webBack()?.setUrl(authPageHref(location.href, false));
  }, []);
  const [turning, setTurning] = useState(false);
  const running = useRef(false);
  const phase = useSharedValue(0);
  const reduced = useReducedMotion();
  const { width } = useWindowDimensions();
  const pageStyle = useAnimatedStyle(() => ({ opacity: 1 - Math.abs(phase.get()) * 0.25,
    transform: [{ perspective: Math.max(900,width*3) }, { rotateY: `${phase.get()*87}deg` }, { translateX: phase.get()*width*0.12 }] }));
  function finish() { running.current = false; setTurning(false); }
  function reveal(next: boolean) {
    setRegister(next);
    phase.set(turnPhases(next).enter);
    phase.set(withTiming(0,{duration:350,easing:ease,reduceMotion:ReduceMotion.System},(done)=>{if(done) runOnJS(finish)();}));
  }
  function flip(next: boolean) {
    if (busy || running.current) return;
    Keyboard.dismiss();
    if (reduced) { setRegister(next); return; }
    running.current=true;setTurning(true);
    phase.set(withTiming(turnPhases(next).leave,{duration:230,easing:ease,reduceMotion:ReduceMotion.System},(done)=>{if(done) runOnJS(reveal)(next);}));
  }
  return <View style={{flex:1}} testID="auth-pages">
    <Animated.View style={[{flex:1,backfaceVisibility:"hidden"},pageStyle]} pointerEvents={turning ? "none" : "auto"} accessibilityElementsHidden={turning} importantForAccessibility={turning ? "no-hide-descendants" : "auto"}>
      {register ? <RegisterScreen googleEnabled={!!onGoogle} onBack={()=>flip(false)} onRegistered={onRegistered} /> :
        <AuthScreen onRegister={()=>flip(true)} busy={busy} error={error} notice={notice} googleOpening={googleOpening} environment={environment} onLogin={onLogin} onGoogle={onGoogle} />}
    </Animated.View>
  </View>;
}
export function SessionEntry({ children }: {children:React.ReactNode}) {
  const progress=useSharedValue(0);
  React.useEffect(()=>{progress.set(timing(1,520));},[progress]);
  const style=useAnimatedStyle(()=>({opacity:progress.get(),transform:[{translateY:(1-progress.get())*18},{scale:0.975+progress.get()*0.025}]}));
  return <Animated.View style={[{flex:1},style]} testID="session-entry">{children}</Animated.View>;
}
