// The sign-in (the approved design, 29 December 2026): the open flower and the name on the leaf, his number and password on the paper. When it
// fails it says which of four things happened, and only the server's own refusal blames what he typed. What he wrote stays as he wrote it.
import React, { useEffect, useRef, useState } from "react";
import { AccessibilityInfo, Animated, Keyboard, KeyboardAvoidingView, Platform, View, useWindowDimensions, type LayoutChangeEvent, type TextInput } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { DayFlower, Field, L, LeafButton, LeafPage, Note, RoundButton, WordMark, useDew, useLetters } from "@naturecare/ui";
import TrainingAccess from "./TrainingAccess";
import { config } from "../services/config";
import { useAnimatedValue } from "./animation";
import { Sheet, useMotion } from "./primitives";
import { EdgeFrame } from "./Stops";
import { entryProblem, type EntryProblem } from "../domain/entry";

const native = Platform.OS !== "web";

export function Login({ busy, problem, onLogin }: { busy: boolean; problem: EntryProblem | null; onLogin: (id: string, password: string) => void }) {
  const [training, setTraining] = useState(false), [forgot, setForgot] = useState(false);
  const [phone, setPhone] = useState(""), [password, setPassword] = useState(""), [visible, setVisible] = useState(false);
  const [keyboard, setKeyboard] = useState(false), [missing, setMissing] = useState(false), [slow, setSlow] = useState(false);
  const shake = useAnimatedValue(0), motion = useMotion(), insets = useSafeAreaInsets();
  const scroll = useRef<{ scrollTo: (to: { y: number; animated: boolean }) => void; scrollToEnd: (to: { animated: boolean }) => void } | null>(null);
  const phoneInput = useRef<React.ElementRef<typeof TextInput>>(null), passwordInput = useRef<React.ElementRef<typeof TextInput>>(null);
  // The field he writes in stays over the keyboard: its place on the page is known, whatever the letters and the phone.
  const spots = useRef({ lead: 0, phone: 0, password: 0 }), here = useRef<"phone" | "password">("phone");
  const measure = (part: "lead" | "phone" | "password") => (event: LayoutChangeEvent) => { spots.current[part] = part === "lead" ? event.nativeEvent.layout.height : event.nativeEvent.layout.y; };
  const reveal = (target?: unknown) => requestAnimationFrame(() => {
    // A browser centres the field by itself; on the phone the page goes to the measured place.
    const el = target as { scrollIntoView?: (to: object) => void } | undefined;
    if (!native) { el?.scrollIntoView?.({ block: "center" }); return; }
    const { lead, [here.current]: y } = spots.current;
    scroll.current?.scrollTo({ y: Math.max(0, lead + y), animated: motion });
  });
  const submit = () => {
    if (busy) return;
    if (!phone.trim() || !password) {
      setMissing(true);
      (phone.trim() ? passwordInput : phoneInput).current?.focus();
      return;
    }
    setMissing(false);
    Keyboard.dismiss();
    onLogin(phone, password);
  };
  useEffect(() => {
    const ios = Platform.OS === "ios";
    const shown = Keyboard.addListener(ios ? "keyboardWillShow" : "keyboardDidShow", (event) => { Keyboard.scheduleLayoutAnimation(event); setKeyboard(true); reveal(); });
    const hidden = Keyboard.addListener(ios ? "keyboardWillHide" : "keyboardDidHide", (event) => { Keyboard.scheduleLayoutAnimation(event); setKeyboard(false); });
    return () => { shown.remove(); hidden.remove(); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [motion]);
  // Both fields say no together, only when the server refused what is written in them.
  useEffect(() => {
    if (!problem) return;
    AccessibilityInfo.announceForAccessibility(entryProblem[problem].title);
    // On a short phone what happened would stand under the button.
    requestAnimationFrame(() => scroll.current?.scrollToEnd({ animated: motion }));
    if (problem !== "cred" || !motion) return;
    Animated.sequence([-5, 5, -4, 4, 0].map((toValue) => Animated.timing(shake, { toValue, duration: 52, useNativeDriver: native, isInteraction: false }))).start();
  }, [problem, motion, shake]);
  useEffect(() => {
    if (!busy) return;
    const timer = setTimeout(() => setSlow(true), 3000);
    return () => { clearTimeout(timer); setSlow(false); };
  }, [busy]);
  if (training) return <TrainingAccess onExit={() => setTraining(false)} />;
  const wrong = problem === "cred" && !busy, said = problem && !busy ? entryProblem[problem] : null, again = !!problem && problem !== "cred";
  return (
    <EdgeFrame>
      <KeyboardAvoidingView style={{ flex: 1 }} behavior="padding" enabled={native} keyboardVerticalOffset={keyboard ? -insets.bottom : 0}>
        <LeafPage ground testID="login-screen" back={null} scrollRef={scroll as never} lead={<View onLayout={measure("lead")}><Lead small={keyboard} /></View>}
          foot={<>
            <LeafButton testID="login-submit" label={busy ? "جارٍ الدخول" : again ? "أعد المحاولة" : "ادخل إلى حسابي"} busy={busy} soft={!phone.trim() || !password} onPress={submit} />
            {/* The preview's own accounts have no training of their own. */}
            {!config.sessionNamespace && !keyboard && <LeafButton kind="text" size="small" label="جرّبه ببيانات تدريب" disabled={busy} onPress={() => setTraining(true)} style={{ alignSelf: "center" }} />}
          </>}>
          <Animated.View testID="login-fields" style={{ gap: 16, width: "100%", maxWidth: 420, alignSelf: "center", paddingTop: 8, transform: [{ translateX: shake }] }}>
            <View onLayout={measure("phone")}>
              <Field ref={phoneInput} testID="login-phone" label="رقم الموبايل" ltr placeholder="09xxxxxxxx" value={phone} onChangeText={setPhone} wrong={wrong} error={missing && !phone.trim() ? "اكتب رقم موبايلك." : undefined}
                autoCapitalize="none" autoComplete="username" keyboardType="phone-pad" returnKeyType="next" submitBehavior="submit" onSubmitEditing={() => passwordInput.current?.focus()}
                onFocus={(event) => { here.current = "phone"; reveal(event.target); }} />
            </View>
            <View onLayout={measure("password")}>
              <Field ref={passwordInput} testID="login-password" label="كلمة المرور" ltr value={password} onChangeText={setPassword} secureTextEntry={!visible} wrong={wrong} error={missing && phone.trim() && !password ? "اكتب كلمة المرور." : undefined}
                autoComplete="current-password" autoCapitalize="none" returnKeyType="go" onSubmitEditing={submit} onFocus={(event) => { here.current = "password"; reveal(event.target); }}
                end={<RoundButton quiet icon={visible ? "eyeoff" : "eye"} label={visible ? "أخفِ كلمة المرور" : "أظهر كلمة المرور"} onPress={() => { setVisible(!visible); passwordInput.current?.focus(); }} style={{ marginLeft: -13 }} />} />
            </View>
            {!!said && <Note testID="login-problem" alert icon={said.icon} tone={said.tone} title={said.title}>{said.text}</Note>}
            {busy && slow && <Note icon="hourglass" title="الشبكة بطيئة">ما زلنا نحاول. لا تحتاج إلى الضغط مجدداً.</Note>}
            <LeafButton kind="text" size="small" label="نسيت كلمة المرور؟" onPress={() => { Keyboard.dismiss(); setForgot(true); }} style={{ alignSelf: "flex-end", marginRight: -10 }} />
          </Animated.View>
        </LeafPage>
      </KeyboardAvoidingView>
      {forgot && <Sheet testID="forgot-sheet" title="نسيت كلمة المرور؟" onClose={() => setForgot(false)} footer={<LeafButton kind="second" label="رجوع إلى الدخول" onPress={() => setForgot(false)} />}>
        <L>تعيّنها الإدارة لك من جديد. اتصل بها واذكر رقم موبايلك.</L>
      </Sheet>}
    </EdgeFrame>
  );
}

function Lead({ small }: { small: boolean }) {
  const dew = useDew(), letters = useLetters(), { width, height } = useWindowDimensions(), low = small || height < 700;
  const preview = !!config.sessionNamespace;
  return (
    <View style={{ alignItems: "center", paddingBottom: low ? 0 : 14 }}>
      <DayFlower lit={24} size={small ? 64 : low ? 88 : 124} pale />
      <WordMark size={Math.min(small ? 26 : 38, width * 0.104)} style={{ marginTop: small ? 4 : 10 }} />
      <L accessibilityRole="header" center size={Math.min(small ? 19 : 23, (width * 0.08) / letters)} weight={700} color="#FFFFFF" style={{ marginTop: small ? 0 : 6 }}>{preview ? "كابتن المعاينة" : "كابتن التوصيل"}</L>
      {!small && <L center size={15} color={dew.soft}>{preview ? "بيانات اختبار مشتركة مع المسوّقة ولوحة الإدارة" : "سجّل دخولك لتصلك طلباتك"}</L>}
    </View>
  );
}
