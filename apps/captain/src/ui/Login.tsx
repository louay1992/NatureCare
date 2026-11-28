import { useAnimatedValue } from "./animation";
import React, { useEffect, useState } from "react";
import {
  Animated,
  Platform,
  ScrollView,
  View,
  TextInput,
  Pressable,
} from "react-native";
import { LinearGradient } from "expo-linear-gradient";
import { SvgXml } from "react-native-svg";
import { Text, Icon, Button, s, colors, useMotion } from "./primitives";
import truck from "./login-truck.json";
export function Login({
  busy,
  error,
  onLogin,
}: {
  busy: boolean;
  error: string;
  onLogin: (id: string, password: string) => void;
}) {
  const [phone, setPhone] = useState(""),
    [password, setPassword] = useState(""),
    [visible, setVisible] = useState(false);
  const drive = useAnimatedValue(0);
  const motion = useMotion();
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
    <LinearGradient
      colors={["#1e3a8a", "#2563eb", "#60a5fa"]}
      style={{ flex: 1 }}
    >
      <ScrollView
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={{ flexGrow: 1, justifyContent: "flex-end" }}
      >
        <View
          style={{
            flex: 1,
            minHeight: 300,
            alignItems: "center",
            justifyContent: "center",
            padding: 24,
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
            <SvgXml xml={truck.svg} width={250} height={150} />
          </Animated.View>
          <Text
            style={{
              fontSize: 28,
              lineHeight: 42,
              fontWeight: "800",
              color: "#fff",
              marginTop: 14,
            }}
          >
            كابتن التوصيل
          </Text>
          <Text style={{ color: "#dbeafe" }}>
            سجّل دخولك لتبدأ استلام طلباتك
          </Text>
        </View>
        <View
          style={{
            backgroundColor: "#fff",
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
                placeholder="رقم الموبايل"
                value={phone}
                autoCapitalize="none"
                autoComplete="username"
                keyboardType="phone-pad"
                onChangeText={setPhone}
                style={[s.input, { flex: 1, textAlign: "left" }]}
              />
            </View>
            <View style={s.row}>
              <Icon name="lock" color={colors.muted} />
              <TextInput
                testID="login-password"
                accessibilityLabel="كلمة المرور"
                placeholder="كلمة المرور"
                value={password}
                autoComplete="current-password"
                secureTextEntry={!visible}
                onChangeText={setPassword}
                onSubmitEditing={() => onLogin(phone, password)}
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
              onPress={() => onLogin(phone, password)}
            />
          </View>
        </View>
      </ScrollView>
    </LinearGradient>
  );
}
