import React, { useEffect, useRef } from "react";
import { AppState, StyleSheet, View } from "react-native";
import { Fingerprint, LockKeyhole, ShieldCheck } from "lucide-react-native";
import Animated, { cancelAnimation, ReduceMotion, useAnimatedStyle, useSharedValue, withRepeat, withSequence } from "react-native-reanimated";
import { Banner, Button, Txt } from "../design/kit";
import { usePalette } from "../design/Theme";
import { timing, useReducedMotionSetting } from "../design/motion";
import { space } from "../design/tokens";
import type { AppearanceOptions } from "../design/appearance";
import { AuthFrame, AuthLink } from "./AuthFrame";

export function AccessMark({ busy, compact = false }: { busy: boolean; compact?: boolean }) {
  const color = usePalette();
  const reduce = useReducedMotionSetting();
  const phase = useSharedValue(0);
  useEffect(() => {
    if (busy && !reduce) phase.set(withRepeat(withSequence(ReduceMotion.System, timing(1, 650), timing(0, 650)), -1));
    else { cancelAnimation(phase); phase.set(0); }
    return () => cancelAnimation(phase);
  }, [busy, phase, reduce]);
  const ring = useAnimatedStyle(() => ({ opacity: 0.25 + phase.get() * 0.4, transform: [{ scale: 1 + phase.get() * 0.07 }] }));
  const scan = useAnimatedStyle(() => ({ opacity: busy ? 0.6 : 0, transform: [{ translateY: phase.get() * 66 }] }));
  return <View testID="biometric-mark" accessible={false} pointerEvents="none" style={[styles.mark, compact && { height: 88, width: 88 }]}>
    <Animated.View style={[styles.ring, { borderColor: color.heroMuted }, compact && { width: 86, height: 86, borderRadius: 43 }, ring]} />
    <View style={[styles.center, { backgroundColor: color.heroFrom, borderColor: color.heroMuted }, compact && { width: 68, height: 68, borderRadius: 24 }]}>
      <Fingerprint size={compact ? 40 : 54} strokeWidth={1.3} color={color.onHero} />
      <Animated.View style={[styles.scan, { backgroundColor: color.onHero }, scan]} />
    </View>
    <View style={[styles.shield, { backgroundColor: color.heroFrom, borderColor: color.heroMuted }]}><ShieldCheck size={20} color={color.onHero} /></View>
  </View>;
}

export function AccessGate({ saved = false, busy, error, name, appearance, unlock, password, logout }: {
  saved?: boolean; busy: boolean; error: string; name?: string; unlock: () => void; password?: () => void; logout?: () => void;
  appearance?: AppearanceOptions;
}) {
  const attempted = useRef(false);
  const latestUnlock = useRef(unlock);
  useEffect(() => { latestUnlock.current = unlock; }, [unlock]);
  useEffect(() => {
    // One prompt per opening. Cancellation stays here until the user chooses an action.
    const attempt = () => {
      if (attempted.current || AppState.currentState !== "active") return;
      attempted.current = true;
      latestUnlock.current();
    };
    const timer = setTimeout(attempt, 350);
    const sub = AppState.addEventListener("change", (state) => { if (state === "active") attempt(); });
    return () => { clearTimeout(timer); sub.remove(); };
  }, []);
  return <AuthFrame appearance={appearance} title={saved ? "أهلاً بعودتك" : "التطبيق مقفل"} subtitle="دخولك الآمن إلى NatureCare">
    <View style={styles.intro}>
      <AccessMark busy={busy} />
      <Txt kind="heading" tone="onHero" style={styles.centerText}>{name ? `أهلاً ${name}` : "حسابك في أمان"}</Txt>
      <Txt kind="small" tone="onHero" style={styles.centerText}>{busy ? "جارٍ التحقق من هويتك…" : "تحقّقي ببصمتك أو بالطريقة الآمنة المتاحة على جهازك."}</Txt>
    </View>
    {!!error && <Banner tone="warning" message={error} />}
    <Button title={saved ? "الدخول بالبصمة أو الوجه" : "فتح التطبيق"} icon={Fingerprint} loading={busy} onPress={unlock} />
    {password && <AuthLink title="الدخول بكلمة المرور" icon={LockKeyhole} disabled={busy} onPress={password} />}
    {logout && <AuthLink title="تسجيل الخروج" disabled={busy} onPress={logout} />}
  </AuthFrame>;
}
const styles = StyleSheet.create({
  intro: { alignItems: "center", gap: space.md }, centerText: { textAlign: "center" },
  mark: { width: 126, height: 126, alignItems: "center", justifyContent: "center", marginVertical: space.sm },
  ring: { position: "absolute", width: 122, height: 122, borderRadius: 61, borderWidth: 1 },
  center: { width: 96, height: 96, borderRadius: 32, borderWidth: 1, alignItems: "center", justifyContent: "center", overflow: "hidden" },
  scan: { position: "absolute", width: 74, height: 2, top: 14, left: 10 },
  shield: { position: "absolute", width: 34, height: 34, borderRadius: 17, bottom: 10, right: 6, alignItems: "center", justifyContent: "center", borderWidth: 1 },
});
