import React, { useEffect, useRef, useState } from "react";
import { ActivityIndicator, Image, Pressable, StyleSheet, View } from "react-native";
import Animated, { FadeIn, ReduceMotion, useReducedMotion } from "react-native-reanimated";
import { Hourglass } from "lucide-react-native";
import { Banner, Txt } from "../design/kit";
import { font, radius, space, touch } from "../design/tokens";
import { AuthLink } from "./AuthFrame";
import { GoogleCancelled, googleAvailable, googleError, googleIdentity, googleSignupStatus, linkGoogle } from "./google";

export function GoogleAuthButton({ title, onPress, disabled = false, loading = false }: {
  title: string;
  onPress: () => void;
  disabled?: boolean;
  loading?: boolean;
}) {
  const reducedMotion = useReducedMotion();
  const label = loading ? "جارٍ ربط حساب Google…" : title;
  const waitingIcon = reducedMotion
    ? <Hourglass size={20} color="#1f1f1f" aria-hidden />
    : <ActivityIndicator size="small" color="#1f1f1f" style={styles.logo} />;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ busy: loading, disabled: disabled || loading }}
      disabled={disabled || loading}
      onPress={onPress}
      style={({ pressed }) => [styles.button, (disabled || loading) && styles.disabled, pressed && styles.pressed]}
    >
      {loading
        ? waitingIcon
        : <Image source={require("../../assets/google-g.png")} style={styles.logo} resizeMode="contain" accessible={false} />}
      <Txt style={styles.label}>{label}</Txt>
    </Pressable>
  );
}

type LinkState = "loading" | "unavailable" | { email: string | null };

export function GoogleSignup({ approved, onContinue }: { approved: boolean; onContinue?: () => void }) {
  const [state, setState] = useState<LinkState>("loading");
  const [message, setMessage] = useState("");
  const [cancelled, setCancelled] = useState(false);
  const [busy, setBusy] = useState(false);
  const [check, setCheck] = useState(0);
  const linking = useRef(false);
  const mounted = useRef(false);
  useEffect(() => {
    mounted.current = true;
    let active = true;
    async function read() {
      if (!(await googleAvailable()) || (!approved && !(await googleSignupStatus()).eligible))
        return "unavailable" as const;
      const current = await googleIdentity();
      return { email: current?.email ?? null };
    }
    void read().then((next) => {
      if (active) setState(next);
    }).catch(() => {
      if (active) setState("unavailable");
    });
    return () => { active = false; mounted.current = false; };
  }, [approved, check]);

  async function connect() {
    if (linking.current) return;
    linking.current = true;
    setBusy(true);
    setMessage("");
    setCancelled(false);
    try {
      await linkGoogle();
      const current = await googleIdentity();
      if (!current) throw Error("Google identity not confirmed");
      if (mounted.current) setState({ email: current.email });
    } catch (e) {
      if (!mounted.current) return;
      if (e instanceof GoogleCancelled) {
        setCancelled(true);
        setMessage("أُلغي ربط Google. حسابك جاهز للدخول برقم الموبايل.");
      } else {
        setMessage(googleError((e as Error).message));
      }
    } finally {
      linking.current = false;
      if (mounted.current) setBusy(false);
    }
  }

  if (typeof state === "string" && !onContinue) return null;
  const linked = typeof state !== "string" && state.email !== null;
  return (
    <Animated.View entering={FadeIn.duration(180).reduceMotion(ReduceMotion.System)} style={styles.section}>
      {state === "loading" && <Banner tone="info" message="جارٍ التحقق من إتاحة ربط Google…" />}
      {state === "unavailable" && <Banner tone="warning" message="تعذّر فتح ربط Google. يمكنك متابعة حسابك برقم الموبايل."
        action={{ title: "إعادة المحاولة", onPress: () => { setState("loading"); setCheck((value) => value + 1); } }} />}
      {!!message && <Banner tone={cancelled ? "info" : "warning"} message={message} />}
      {typeof state !== "string" && (
        linked
          ? <View style={styles.section}>
              <Banner tone="success" message="تم ربط حساب Google" />
              {!!state.email && <Txt kind="small" tone="soft" style={styles.email}>{state.email}</Txt>}
            </View>
          : <GoogleAuthButton title={message ? "إعادة محاولة ربط Google" : "المتابعة باستخدام Google"} onPress={() => void connect()} loading={busy} />
      )}
      {onContinue && <AuthLink publicAuth title={linked ? "متابعة" : "المتابعة برقم الموبايل"} disabled={busy} onPress={() => {
        setMessage("");
        onContinue();
      }} />}
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  button: {
    minHeight: touch,
    flexDirection: "row-reverse",
    alignItems: "center",
    gap: space.md,
    paddingHorizontal: space.lg,
    paddingVertical: space.sm,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: "#747775",
    backgroundColor: "#fff",
  },
  pressed: { opacity: 0.8 },
  disabled: { opacity: 0.72 },
  label: { flex: 1, color: "#1f1f1f", textAlign: "center", fontFamily: font.bold },
  logo: { width: 20, height: 20 },
  section: { gap: space.sm },
  email: { writingDirection: "ltr", textAlign: "right" },
});
