import React, { useEffect, useRef, useState } from "react";
import { View } from "react-native";
import { PackageSearch, WifiOff } from "lucide-react-native";
import { StatePanel } from "@naturecare/ui";
import { Button, Skeleton } from "../../design/kit";
import { space } from "../../design/tokens";
import { usePalette } from "../../design/Theme";

// An order screen whose order is not in her list (a notification or an address for an order deleted, of another account,
// or an old link). It reads her orders once; while that read runs it is shaped like the order it may bring (the status
// card, two lines, the totals), so the details land in place rather than after a spinner; once it has run without the order it
// says the order is not hers to see, with the way back to «طلباتي» (never an endless «جارٍ تحميل الطلب…»). When the
// read brings the order, the screen above swaps to its details.
export function OrderMissing({ refresh, back }: { refresh: () => Promise<void>; back: () => void }) {
  const color = usePalette();
  const [phase, setPhase] = useState<"checking" | "missing" | "failed">("checking");
  const mounted = useRef(true);
  const read = React.useCallback(() => {
    refresh().then(() => { if (mounted.current) setPhase("missing"); }, () => { if (mounted.current) setPhase("failed"); });
  }, [refresh]);
  const check = () => { setPhase("checking"); read(); };
  // Keyed by the order in the shell: another order is another screen, read from the start.
  useEffect(() => {
    mounted.current = true;
    read();
    return () => { mounted.current = false; };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <View style={{ padding: space.md, gap: space.md }} testID="order-missing">
      {phase === "checking" ? (
        <View key="checking" accessible accessibilityRole="progressbar" accessibilityLabel="جارٍ تحميل الطلب" accessibilityState={{ busy: true }}
          testID="order-checking">
          <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={{ gap: space.md }}>
            <Skeleton height={124} />
            <Skeleton height={76} />
            <Skeleton height={76} />
            <Skeleton height={60} />
          </View>
        </View>
      ) : phase === "missing" ? (
        <StatePanel key="missing" icon={<PackageSearch size={28} color={color.brand} strokeWidth={1.8} />} title="هذا الطلب غير موجود في طلباتك"
          body="ربما حُذف، أو يخص حساباً آخر، أو أن الرابط قديم."
          action={<Button title="العودة إلى طلباتي" onPress={back} />} />
      ) : (
        <StatePanel key="failed" tone="problem" icon={<WifiOff size={26} color={color.danger} strokeWidth={1.7} />} title="تعذّر تحميل الطلب"
          body="تحققي من الاتصال ثم أعيدي المحاولة."
          action={<View style={{ alignSelf: "stretch", gap: space.sm }}>
            <Button title="إعادة المحاولة" onPress={check} />
            <Button title="العودة إلى طلباتي" variant="ghost" onPress={back} />
          </View>} />
      )}
    </View>
  );
}
