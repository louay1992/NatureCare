// The saved-login gate: the system biometric prompt opens the captain's own session; «الدخول بالطريقة المعتادة» is
// always there (reference v1.7, section 2). A scan frame shows the wait, still when motion is reduced (TechZoid).
import React, { useEffect, useRef, useState } from "react";
import { Animated, Easing, Platform, View } from "react-native";
import { Button, Icon, Text, useMotion, useTheme } from "./primitives";
import { useAnimatedValue } from "./animation";
import { biometric } from "../services/biometric";
import { BrandImage } from "../services/branding";

export function BiometricGate({ owner, name, onOpen, onPassword }: { owner: string; name: string; onOpen: () => void; onPassword: () => void }) {
  const { colors, s } = useTheme();
  const motion = useMotion();
  const [state, setState] = useState<"idle" | "waiting" | "cancelled" | "changed">("idle");
  const scan = useAnimatedValue(0);
  const asked = useRef(false);
  const ask = async () => {
    setState("waiting");
    const result = await biometric.unlock(owner);
    if (result === "ok") onOpen();
    else if (result === "changed") {
      await biometric.disable();
      setState("changed");
    } else setState("cancelled");
  };
  useEffect(() => {
    if (asked.current) return;
    asked.current = true;
    // Prompt once on open; later attempts are the captain's choice.
    const t = setTimeout(() => void ask(), 250);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  useEffect(() => {
    if (!motion || state !== "waiting") return;
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(scan, { toValue: 1, duration: 900, easing: Easing.inOut(Easing.quad), useNativeDriver: Platform.OS !== "web" }),
        Animated.timing(scan, { toValue: 0, duration: 900, easing: Easing.inOut(Easing.quad), useNativeDriver: Platform.OS !== "web" }),
      ]),
    );
    loop.start();
    return () => loop.stop();
  }, [motion, state, scan]);
  const message =
    state === "changed"
      ? "تغيّرت بصمات الجهاز أو الحساب، فأُلغي حفظ الدخول. ادخل بالطريقة المعتادة ثم فعّله من الإعدادات."
      : state === "cancelled"
        ? "لم يكتمل التحقق. جرّب البصمة مجدداً أو ادخل بالطريقة المعتادة."
        : "استخدم بصمتك لفتح حسابك على هذا الجهاز.";
  return (
    <View testID="biometric-gate" style={{ flex: 1, backgroundColor: colors.navy, alignItems: "center", justifyContent: "center", padding: 24, gap: 18 }}>
      <BrandImage style={{ width: 88, height: 88, borderRadius: 24 }} />
      <Text accessibilityRole="header" style={{ color: "#fff", fontSize: 25, fontWeight: "700", textAlign: "center" }}>
        أهلاً {name}
      </Text>
      <View style={{ width: 120, height: 120, alignItems: "center", justifyContent: "center" }}>
        {/* Scan frame corners and a line that sweeps while the system prompt waits. */}
        {(["tl", "tr", "bl", "br"] as const).map((c) => (
          <View
            key={c}
            style={{
              position: "absolute",
              width: 28,
              height: 28,
              borderColor: colors.accent,
              [c[0] === "t" ? "top" : "bottom"]: 0,
              [c[1] === "l" ? "left" : "right"]: 0,
              borderTopWidth: c[0] === "t" ? 3 : 0,
              borderBottomWidth: c[0] === "b" ? 3 : 0,
              borderLeftWidth: c[1] === "l" ? 3 : 0,
              borderRightWidth: c[1] === "r" ? 3 : 0,
              borderRadius: 6,
            }}
          />
        ))}
        <Icon name="lock" size={44} color="#fff" />
        {state === "waiting" && (
          <Animated.View
            style={{ position: "absolute", left: 12, right: 12, height: 2, backgroundColor: colors.accent, opacity: 0.85, transform: [{ translateY: scan.interpolate({ inputRange: [0, 1], outputRange: [-44, 44] }) }] }}
          />
        )}
      </View>
      <Text accessibilityLiveRegion="polite" style={{ color: colors.headerText, textAlign: "center", fontSize: 16 }}>
        {message}
      </Text>
      <View style={{ alignSelf: "stretch", gap: 10 }}>
        {state !== "changed" && <Button label={state === "waiting" ? "بانتظار البصمة…" : "افتح بالبصمة"} icon="lock" disabled={state === "waiting"} onPress={() => void ask()} testID="biometric-open" />}
        <Button outline label="الدخول بالطريقة المعتادة" onPress={onPassword} testID="biometric-password" />
      </View>
      <Text style={[s.muted, { color: colors.headerText, fontSize: 13, textAlign: "center" }]}>البصمة لا تغادر جهازك، ولا تُرسل إلى NatureCare.</Text>
    </View>
  );
}
