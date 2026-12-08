import React, { useEffect, useRef, useState } from "react";
import { ActivityIndicator, AppState, Platform, View } from "react-native";
import * as LocalAuthentication from "expo-local-authentication";
import { EyeOff, ShieldCheck } from "lucide-react-native";
import { PlatformNote } from "@naturecare/ui";
import { Banner, Button, Card, Txt } from "../../design/kit";
import { FlexSwitch as Switch } from "../../design/FlexSwitch";
import { usePalette } from "../../design/Theme";
import { space } from "../../design/tokens";
import { rtlRow } from "../storefront/controls";
import { type LocalLocks } from "../authProtection";

export type Protection = {
  saved: boolean;
  remember: (active: boolean) => Promise<void>;
  locks: LocalLocks;
  setLock: (scope: keyof LocalLocks, value: boolean) => Promise<void>;
};

/** Her «إخفاء المبالغ والأرباح» preference (the same one as on «حسابي»), offered beside the web explanation. */
export type AmountsPreference = { hidden: boolean; set: (hidden: boolean) => void };

/** The browser has no device lock: the biometric sign-in and the app, wallet and payout locks live in the phone app, and a
 *  lock set on her phone stays on her phone. Said here instead of the card vanishing, with what protects her on a shared
 *  computer: hiding the amounts (right here) and signing out when she is done. */
export function WebProtectionNote({ amounts }: { amounts?: AmountsPreference }) {
  const color = usePalette();
  return <PlatformNote testID="protection-web" tone="gold" icon={<ShieldCheck size={22} color={color.goldInk} aria-hidden />}
    title="حماية هذا الجهاز"
    body="البصمة وقفل التطبيق وقفل المحفظة تعمل في تطبيق الهاتف، والأقفال المفعّلة على هاتفك تبقى عليه ولا تنتقل إلى المتصفح. على جهاز مشترك أخفي المبالغ وسجّلي الخروج عند الانتهاء.">
    {amounts && <View style={{ ...rtlRow, minHeight: 48, gap: space.md }}>
      <EyeOff size={20} color={color.brand} aria-hidden />
      <View style={{ flex: 1 }}>
        <Txt>إخفاء المبالغ والأرباح</Txt>
        <Txt kind="caption" tone="soft">{amounts.hidden ? "المبالغ مخفية في كل الشاشات." : "تظهر المبالغ لمن يرى الشاشة."}</Txt>
      </View>
      <Switch value={amounts.hidden} accessibilityLabel="إخفاء المبالغ والأرباح"
        trackColor={{ true: color.brand, false: color.lineStrong }} onValueChange={amounts.set} />
    </View>}
  </PlatformNote>;
}

export function ProtectionSettings({ protection, amounts }: { protection: Protection; amounts?: AmountsPreference }) {
  const color = usePalette();
  const [pending, setPending] = useState("");
  const [level, setLevel] = useState<number>();
  const [error, setError] = useState("");
  const running = useRef(false);
  useEffect(() => {
    if (Platform.OS === "web") return;
    let live = true;
    const inspect = () => {
      void LocalAuthentication.getEnrolledLevelAsync().then((value) => { if (live) setLevel(value); })
        .catch(() => { if (live) setError("تعذّر التحقق من حماية الجهاز. أعيدي فحصها."); });
    };
    inspect();
    const listener = AppState.addEventListener("change", (state) => { if (state === "active") inspect(); });
    return () => { live = false; listener.remove(); };
  }, []);
  if (Platform.OS === "web") return <WebProtectionNote amounts={amounts} />;
  async function apply(label: string, action: () => Promise<void>) {
    if (running.current) return;
    running.current = true;
    setPending(label);
    setError("");
    try { await action(); } catch (problem) { setError((problem as Error).message); }
    finally { running.current = false; setPending(""); }
  }
  const hasDeviceLock = level != null && level !== LocalAuthentication.SecurityLevel.NONE;
  const hasStrongBiometric = level === LocalAuthentication.SecurityLevel.BIOMETRIC_STRONG;
  const options = [
    { label: "حفظ الدخول بالبصمة أو الوجه", enabled: protection.saved, available: hasStrongBiometric, set: protection.remember },
    { label: "قفل التطبيق عند الخروج منه", enabled: protection.locks.app, available: hasDeviceLock, set: (active: boolean) => protection.setLock("app", active) },
    { label: "قفل المحفظة", enabled: protection.locks.wallet, available: hasDeviceLock, set: (active: boolean) => protection.setLock("wallet", active) },
    { label: "التحقق قبل إرسال طلب قبض", enabled: protection.locks.payout, available: hasDeviceLock, set: (active: boolean) => protection.setLock("payout", active) },
  ];
  return <Card>
    <Txt kind="heading" accessibilityRole="header">حماية هذا الجهاز</Txt>
    <Txt kind="small" tone="soft">{level == null ? "جارٍ التحقق من حماية الجهاز…" : hasStrongBiometric
      ? "بصمة قوية متاحة على هذا الجهاز" : hasDeviceLock ? "رمز الجهاز متاح. حفظ الدخول يحتاج بصمة قوية."
      : "فعّلي رمز قفل أو بصمة من إعدادات الجهاز لإتاحة الحماية."}</Txt>
    {options.map(({ label, enabled, available, set }) => <View key={label} style={{ ...rtlRow, minHeight: 48, gap: space.md }}>
      <View style={{ flex: 1 }}>
        <Txt>{label}</Txt>
        {pending === label && <Txt kind="caption" tone="soft" accessibilityLiveRegion="polite">بانتظار التحقق من الجهاز…</Txt>}
      </View>
      {pending === label && <ActivityIndicator size="small" color={color.brand} />}
      <Switch value={enabled} disabled={!!pending || (!enabled && !available)} accessibilityLabel={label}
        accessibilityState={{ busy: pending === label, disabled: !!pending || (!enabled && !available) }}
        trackColor={{ true: color.brand, false: color.lineStrong }} onValueChange={(value) => void apply(label, () => set(value))} />
    </View>)}
    {!!error && <Banner tone="warning" message={error} />}
    {level == null && !!error && <Button title="فحص حماية الجهاز" variant="ghost" onPress={() => {
      setError("");
      void LocalAuthentication.getEnrolledLevelAsync().then(setLevel).catch(() => setError("تعذّر فحص حماية الجهاز."));
    }} />}
  </Card>;
}
