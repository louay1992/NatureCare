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
  Linking,
  Alert,
  KeyboardAvoidingView,
  Image,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { LinearGradient } from "expo-linear-gradient";
import { Text, Icon, Button, useTheme, useMotion } from "./primitives";
export function Login({
  busy,
  error,
  onLogin,
}: {
  busy: boolean;
  error: string;
  onLogin: (id: string, password: string) => void;
}) {
  const { colors, s } = useTheme();
  const [phone, setPhone] = useState(""),
    [password, setPassword] = useState(""),
    [visible, setVisible] = useState(false),
    [keyboardOpen, setKeyboardOpen] = useState(false);
  const scroll = useRef<React.ElementRef<typeof ScrollView>>(null);
  const passwordInput = useRef<React.ElementRef<typeof TextInput>>(null);
  const insets = useSafeAreaInsets();
  const drive = useAnimatedValue(0);
  const motion = useMotion();
  const revealForm = () =>
    requestAnimationFrame(() =>
      scroll.current?.scrollToEnd({ animated: motion }),
    );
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
              <Image
                source={require("../../assets/captain-512.png")}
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
              كابتن التوصيل
            </Text>
            {!keyboardOpen && (
              <Text style={{ color: colors.headerText }}>
                سجّل دخولك لتبدأ استلام طلباتك
              </Text>
            )}
          </View>
          <View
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
              style={{
                width: "100%",
                maxWidth: 420,
                alignSelf: "center",
                gap: 12,
              }}
            >
              <View style={s.row}>
                <Icon name="phone" color={colors.muted} />
                <TextInput
                  testID="login-phone"
                  accessibilityLabel="رقم الموبايل"
                  placeholderTextColor={colors.muted}
                  placeholder="رقم الموبايل"
                  value={phone}
                  autoCapitalize="none"
                  autoComplete="username"
                  keyboardType="phone-pad"
                  onChangeText={setPhone}
                  onFocus={revealForm}
                  returnKeyType="next"
                  submitBehavior="submit"
                  onSubmitEditing={() => passwordInput.current?.focus()}
                  style={[s.input, { flex: 1, textAlign: "left" }]}
                />
              </View>
              <View style={s.row}>
                <Icon name="lock" color={colors.muted} />
                <TextInput
                  ref={passwordInput}
                  testID="login-password"
                  accessibilityLabel="كلمة المرور"
                  placeholderTextColor={colors.muted}
                  placeholder="كلمة المرور"
                  value={password}
                  autoComplete="current-password"
                  secureTextEntry={!visible}
                  onChangeText={setPassword}
                  onFocus={revealForm}
                  returnKeyType="go"
                  onSubmitEditing={submit}
                  style={[s.input, { flex: 1, textAlign: "left" }]}
                />
                <Pressable
                  accessibilityLabel="إظهار كلمة المرور"
                  onPress={() => setVisible(!visible)}
                  style={s.iconButton}
                >
                  <Icon name="eye" color={colors.muted} />
                </Pressable>
              </View>
              {error && <Text style={{ color: colors.red }}>{error}</Text>}
              <Button
                testID="login-submit"
                label={busy ? "جارٍ الدخول…" : "دخول"}
                disabled={busy || !phone.trim() || !password}
                onPress={submit}
              />
              <Button
                outline
                label="تجربة تسجيل الدخول والتحقق"
                onPress={() => {
                  void Linking.openURL("https://dashboard.nature-care.net/console/practice")
                    .catch(() => Alert.alert("تعذّر فتح حساب التدريب", "افتح صفحة التدريب من مركز إدارة NatureCare."));
                }}
              />
            </View>
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </LinearGradient>
  );
}
