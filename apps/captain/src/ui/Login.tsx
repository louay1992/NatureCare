import TrainingAccess from "./TrainingAccess";
import { config } from "../services/config";
import { useAnimatedValue } from "./animation";
import React, { useEffect, useRef, useState } from "react";
import {
  Animated,
  Platform,
  ScrollView,
  View,
  TextInput,
  Pressable,
  Keyboard,
  KeyboardAvoidingView,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { LinearGradient } from "expo-linear-gradient";
import { Text, Icon, Button, useTheme, useMotion } from "./primitives";
import { BrandImage } from "../services/branding";
import { FocusGlow } from "@naturecare/ui";
export function Login({
  busy,
  error,
  onLogin,
}: {
  busy: boolean;
  error: string;
  onLogin: (id: string, password: string) => void;
}) {
  const [training,setTraining]=useState(false);
  const { colors, s } = useTheme();
  const [phone, setPhone] = useState(""),
    [password, setPassword] = useState(""),
    [visible, setVisible] = useState(false),
    [keyboardOpen, setKeyboardOpen] = useState(false),
    [focused, setFocused] = useState<"phone" | "password" | null>(null);
  const shake = useAnimatedValue(0);
  const scroll = useRef<React.ElementRef<typeof ScrollView>>(null);
  const passwordInput = useRef<React.ElementRef<typeof TextInput>>(null);
  const insets = useSafeAreaInsets();
  const drive = useAnimatedValue(0);
  const motion = useMotion();
  // Keep the focused field (not just the end of the form) above the keyboard.
  const spots = useRef({ card: 0, inner: 0, phone: 0, password: 0 });
  const focusedRef = useRef<"phone" | "password" | null>(null);
  const typingPassword = useRef(false);
  const revealForm = (target?: unknown) =>
    requestAnimationFrame(() => {
      // The web build lets the browser centre the focused field; native uses the measured positions.
      const el = target as { scrollIntoView?: (o: object) => void } | undefined;
      if (Platform.OS === "web" && el?.scrollIntoView) return el.scrollIntoView({ block: "center" });
      const k = focusedRef.current;
      if (!k) return scroll.current?.scrollToEnd({ animated: motion });
      const p = spots.current;
      scroll.current?.scrollTo({ y: Math.max(0, p.card + p.inner + p[k] - 12), animated: motion });
    });
  const submit = () => {
    if (busy || !phone.trim() || !password) return;
    Keyboard.dismiss();
    onLogin(phone, password);
  };
  useEffect(() => {
    const shown = Keyboard.addListener(
      Platform.OS === "ios" ? "keyboardWillShow" : "keyboardDidShow",
      (event) => {
        Keyboard.scheduleLayoutAnimation(event);
        setKeyboardOpen(true);
        requestAnimationFrame(() =>
          scroll.current?.scrollToEnd({ animated: motion }),
        );
      },
    );
    const hidden = Keyboard.addListener(
      Platform.OS === "ios" ? "keyboardWillHide" : "keyboardDidHide",
      (event) => {
        Keyboard.scheduleLayoutAnimation(event);
        setKeyboardOpen(false);
      },
    );
    return () => {
      shown.remove();
      hidden.remove();
    };
  }, [motion]);
  useEffect(() => {
    if (!motion) {
      drive.setValue(0);
      return;
    }
    const a = Animated.loop(
      Animated.sequence([
        Animated.timing(drive, {
          toValue: 1,
          duration: 1600,
          useNativeDriver: Platform.OS !== "web",
        }),
        Animated.timing(drive, {
          toValue: 0,
          duration: 1600,
          useNativeDriver: Platform.OS !== "web",
        }),
      ]),
    );
    a.start();
    return () => a.stop();
  }, [drive, motion]);
  // Shake both fields together when the server refuses the credentials (Motion UI 7B; owner's auth brief, 7 December
  // 2026): a quick decaying side-to-side, unless motion is reduced. The refusal itself is said under the password.
  useEffect(() => {
    if (!error || !motion) return;
    Animated.sequence([10, -9, 7, -5, 2, 0].map((toValue, i) => Animated.timing(shake, { toValue, duration: i === 0 ? 55 : 70, useNativeDriver: Platform.OS !== "web" }))).start();
  }, [error, motion, shake]);
  if(training)return <TrainingAccess onExit={()=>setTraining(false)} />;
  return (
    <LinearGradient colors={[colors.navy, colors.navy]} style={{ flex: 1 }}>
      <KeyboardAvoidingView
        style={{ flex: 1 }}
        behavior="padding"
        enabled={Platform.OS !== "web"}
        keyboardVerticalOffset={insets.top}
      >
        <ScrollView
          ref={scroll}
          style={{ flex: 1 }}
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode="on-drag"
          onLayout={() => {
            if (keyboardOpen) revealForm();
          }}
          contentContainerStyle={{ flexGrow: 1, justifyContent: "flex-end" }}
        >
          <View
            style={{
              flex: 1,
              minHeight: keyboardOpen ? 148 : 300,
              alignItems: "center",
              justifyContent: "center",
              padding: keyboardOpen ? 10 : 24,
            }}
          >
            <Animated.View
              style={{
                transform: [
                  {
                    translateX: drive.interpolate({
                      inputRange: [0, 1],
                      outputRange: [-6, 6],
                    }),
                  },
                ],
              }}
            >
              <BrandImage
                accessibilityLabel="دراجة توصيل NatureCare"
                resizeMode="contain"
                style={{
                  width: keyboardOpen ? 96 : 220,
                  height: keyboardOpen ? 96 : 220,
                  borderRadius: keyboardOpen ? 22 : 44,
                }}
              />
            </Animated.View>
            <Text
              style={{
                fontSize: keyboardOpen ? 20 : 28,
                lineHeight: keyboardOpen ? 28 : 42,
                fontWeight: "700",
                color: "#fff",
                marginTop: keyboardOpen ? 0 : 14,
              }}
            >
              {config.sessionNamespace ? "كابتن المعاينة" : "كابتن التوصيل"}
            </Text>
            {!keyboardOpen && (
              <Text style={{ color: colors.headerText }}>
                {config.sessionNamespace ? "بيانات اختبار مشتركة مع المسوّقة ولوحة الإدارة" : "سجّل دخولك لتبدأ استلام طلباتك"}
              </Text>
            )}
          </View>
          <View
            onLayout={(e) => (spots.current.card = e.nativeEvent.layout.y)}
            style={{
              backgroundColor: colors.card,
              borderTopLeftRadius: 28,
              borderTopRightRadius: 28,
              padding: 22,
              paddingBottom: 38,
              gap: 14,
            }}
          >
            <View
              onLayout={(e) => (spots.current.inner = e.nativeEvent.layout.y)}
              style={{
                width: "100%",
                maxWidth: 420,
                alignSelf: "center",
                gap: 12,
              }}
            >
              {/* Motion UI "login": labels above the fields, 56px fields, 16 between and 32 before the one primary
                  action, a 2px focus ring under the shared ivory-gold glow (FocusGlow, one field at a time), and a
                  short shake of both fields when the credentials are refused. */}
              <Animated.View testID="login-fields" style={{ gap: 12, transform: [{ translateX: shake }] }}>
              <View style={{ gap: 6 }} onLayout={(e) => (spots.current.phone = e.nativeEvent.layout.y)}>
                <Text style={{ fontSize: 13, fontWeight: "700" }}>رقم الموبايل</Text>
                <FocusGlow active={focused === "phone"} radius={14}>
                <TextInput
                  testID="login-phone"
                  accessibilityLabel="رقم الموبايل"
                  placeholderTextColor={colors.muted}
                  placeholder="09xxxxxxxx"
                  value={phone}
                  autoCapitalize="none"
                  autoComplete="username"
                  keyboardType="phone-pad"
                  onChangeText={setPhone}
                  onFocus={(e) => {
                    setFocused("phone");
                    focusedRef.current = "phone";
                    revealForm(e.target);
                  }}
                  onBlur={() => setFocused(null)}
                  returnKeyType="next"
                  submitBehavior="submit"
                  onSubmitEditing={() => passwordInput.current?.focus()}
                  style={[s.input, { textAlign: "left" }, focused === "phone" && { borderWidth: 2, borderColor: colors.primary }, !!error && focused !== "phone" && { borderColor: colors.red }]}
                />
                </FocusGlow>
              </View>
              <View style={{ gap: 6 }} onLayout={(e) => (spots.current.password = e.nativeEvent.layout.y)}>
                <Text style={{ fontSize: 13, fontWeight: "700" }}>كلمة المرور</Text>
                <FocusGlow active={focused === "password"} radius={14}>
                <View style={[s.input, { flexDirection: "row", alignItems: "center", paddingVertical: 0, paddingHorizontal: 4, gap: 4 }, focused === "password" && { borderWidth: 2, borderColor: colors.primary }, !!error && { borderColor: colors.red }]}>
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={visible ? "إخفاء كلمة المرور" : "إظهار كلمة المرور"}
                    // The eye keeps the focus in the password: a tap while typing puts it back (on the web the
                    // click blurs the input first), so the glow and the keyboard stay put.
                    onPressIn={() => { typingPassword.current = focusedRef.current === "password" && focused === "password"; }}
                    onPress={() => {
                      setVisible(!visible);
                      if (typingPassword.current) passwordInput.current?.focus();
                    }}
                    style={{ width: 48, height: 48, alignItems: "center", justifyContent: "center" }}
                  >
                    <Icon name={visible ? "lock" : "eye"} color={colors.muted} />
                  </Pressable>
                  <TextInput
                    ref={passwordInput}
                    testID="login-password"
                    accessibilityLabel="كلمة المرور"
                    placeholderTextColor={colors.muted}
                    value={password}
                    autoComplete="current-password"
                    secureTextEntry={!visible}
                    onChangeText={setPassword}
                    onFocus={(e) => {
                      setFocused("password");
                      focusedRef.current = "password";
                      revealForm(e.target);
                    }}
                    onBlur={() => setFocused(null)}
                    returnKeyType="go"
                    onSubmitEditing={submit}
                    style={{ flex: 1, minHeight: 52, fontSize: 16, fontFamily: "Arabic", color: colors.text, textAlign: "left" }}
                  />
                </View>
                </FocusGlow>
                {!!error && (
                  <Text accessibilityRole="alert" style={{ color: colors.red, fontSize: 13 }}>
                    {error}
                  </Text>
                )}
              </View>
              </Animated.View>
              <View style={{ height: 16 }} />
              <Button
                testID="login-submit"
                label={busy ? "جارٍ الدخول…" : "تسجيل الدخول"}
                disabled={busy || !phone.trim() || !password}
                onPress={submit}
              />
              <Text style={[s.muted, { textAlign: "center" }]}>نسيت كلمة المرور؟ تواصل مع الإدارة لإعادة تعيينها.</Text>
              {!config.sessionNamespace && <Pressable accessibilityRole="button" accessibilityLabel="وصول تدريبي" onPress={() => setTraining(true)} style={{ minHeight: 44, alignItems: "center", justifyContent: "center" }}>
                <Text style={{ color: colors.primary, fontWeight: "700", fontSize: 13 }}>وصول تدريبي</Text>
              </Pressable>}
            </View>
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </LinearGradient>
  );
}
