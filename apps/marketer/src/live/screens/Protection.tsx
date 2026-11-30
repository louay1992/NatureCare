import React, { useEffect, useRef, useState } from "react";
import { ActivityIndicator, AppState, Platform, View } from "react-native";
import * as LocalAuthentication from "expo-local-authentication";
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

export function ProtectionSettings({ protection }: { protection: Protection }) {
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
  if (Platform.OS === "web") return null;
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
