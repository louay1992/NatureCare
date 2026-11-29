import React, { useState } from "react";
import { Platform, Switch, View } from "react-native";
import { Banner, Card, Txt } from "../../design/kit";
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
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  if (Platform.OS === "web") return null;
  async function apply(action: () => Promise<void>) {
    if (busy) return;
    setBusy(true);
    setError("");
    try { await action(); } catch (problem) { setError((problem as Error).message); }
    finally { setBusy(false); }
  }
  const options = [
    { label: "حفظ الدخول بالبصمة أو الوجه", enabled: protection.saved, set: protection.remember },
    { label: "قفل التطبيق عند الخروج منه", enabled: protection.locks.app, set: (active: boolean) => protection.setLock("app", active) },
    { label: "قفل المحفظة", enabled: protection.locks.wallet, set: (active: boolean) => protection.setLock("wallet", active) },
    { label: "التحقق قبل إرسال طلب قبض", enabled: protection.locks.payout, set: (active: boolean) => protection.setLock("payout", active) },
  ];
  return <Card>
    <Txt kind="heading">حماية هذا الجهاز</Txt>
    {options.map(({ label, enabled, set }) => <View key={label} style={{ ...rtlRow, minHeight: 48, gap: space.md }}>
      <Txt style={{ flex: 1 }}>{label}</Txt>
      <Switch value={enabled} disabled={busy} accessibilityLabel={label} trackColor={{ true: color.brand }}
        onValueChange={(value) => void apply(() => set(value))} />
    </View>)}
    {!!error && <Banner tone="warning" message={error} />}
  </Card>;
}
