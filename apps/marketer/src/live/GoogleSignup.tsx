import React, { useEffect, useRef, useState } from "react";
import { ActivityIndicator, Image, Pressable, StyleSheet, View } from "react-native";
import Animated, { FadeIn, ReduceMotion } from "react-native-reanimated";
import { useReducedMotionSetting } from "../design/motion";
import { Hourglass } from "lucide-react-native";
import { Banner, Txt } from "../design/kit";
import { font, radius, space, touch } from "../design/tokens";
import { AuthLink } from "./AuthFrame";
import { GoogleCancelled, googleAvailable, googleError, googleIdentity, googleLeavesPage, googleSignupStatus, linkGoogle } from "./google";

/** In the browser Google opens in this page: she is told before she leaves that she comes back here. */
export const GOOGLE_ROUND_TRIP = "تنتقلين إلى صفحة Google لاختيار حسابك، ثم تعودين إلى NatureCare تلقائياً.";

export function GoogleAuthButton({ title, onPress, disabled = false, loading = false, loadingLabel }: {
  title: string;
  onPress: () => void;
  disabled?: boolean;
  loading?: boolean;
  loadingLabel?: string;
}) {
  const reducedMotion = useReducedMotionSetting();
  const label = loading ? loadingLabel ?? (googleLeavesPage ? "جارٍ فتح صفحة Google…" : "جارٍ ربط حساب Google…") : title;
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

/** `notice` is what came back from Google in the browser (google.ts completeGoogleReturn) when the link did not finish. */
export function GoogleSignup({ approved, onContinue, notice = "" }: { approved: boolean; onContinue?: () => void; notice?: string }) {
  const [state, setState] = useState<LinkState>("loading");
  const [message, setMessage] = useState(notice);
  const [cancelled, setCancelled] = useState(false);
  const [busy, setBusy] = useState(false);
  const [check, setCheck] = useState(0);
  const linking = useRef(false);
  const mounted = useRef(false);
  useEffect(() => {
    mounted.current = true;
    let active = true;
    async function read() {
      if (!(await googleAvailable())) return "unavailable" as const;
      // A link that already finished (she came back from Google in the browser) shows as linked whatever the
      // eligibility answer says now.
      const current = await googleIdentity();
      if (current) return { email: current.email };
      if (!approved && !(await googleSignupStatus()).eligible) return "unavailable" as const;
      return { email: null };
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
      await linkGoogle("signup");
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
          : <View style={styles.section}>
              <GoogleAuthButton title={message ? "إعادة محاولة ربط Google" : "المتابعة باستخدام Google"} onPress={() => void connect()} loading={busy} />
              {googleLeavesPage && <Txt kind="caption" tone="soft" style={styles.hint}>{GOOGLE_ROUND_TRIP}</Txt>}
            </View>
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
  hint: { textAlign: "center" },
});
