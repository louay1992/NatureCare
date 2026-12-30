// What is coming, drawn in the shape it will have: the icon, the name and the small line of a row, and its amount across from them. No card and
// no spinner. A screen reader hears one busy label instead of the shapes; with reduced motion they stand without the light that passes over them.
import React, { useEffect, useState } from "react";
import { View } from "react-native";
import { LeafButton, SkeletonBlock } from "@naturecare/ui";

type Props = { label: string; count?: number; lines?: number; amount?: boolean; testID?: string };
const busy = (label: string, testID: string) => ({ testID, accessible: true, accessibilityRole: "progressbar", accessibilityLabel: label, accessibilityState: { busy: true }, accessibilityLiveRegion: "polite" }) as const;
// Names are not all of one length.
const NAME = ["58%", "72%", "46%", "64%"] as const, NOTE = ["82%", "54%", "70%", "60%"] as const;

/** A list of orders, records or people that is loading. `lines`: the small lines under each name. */
export function ListLoading({ label, count = 3, lines = 2, amount = true, testID = "list-loading" }: Props) {
  return (
    <View {...busy(label, testID)} style={{ alignSelf: "stretch" }}>
      {Array.from({ length: count }, (_, i) => (
        <View key={i} style={{ flexDirection: "row-reverse", alignItems: "center", gap: 13, minHeight: 64, paddingVertical: 11 }}>
          <SkeletonBlock width={48} height={42} radius={18} />
          <View style={{ flex: 1, minWidth: 0, alignItems: "flex-end", gap: 8 }}>
            <SkeletonBlock width={NAME[i % 4]} height={16} />
            {Array.from({ length: lines }, (_, n) => <SkeletonBlock key={n} width={NOTE[(i + n) % 4]} height={12} />)}
          </View>
          {amount && <SkeletonBlock width={74} height={16} />}
        </View>
      ))}
    </View>
  );
}

/** A summary that is loading: its amount and what stands under it. */
export function SummaryLoading({ label, testID = "summary-loading" }: { label: string; testID?: string }) {
  return (
    <View {...busy(label, testID)} style={{ gap: 10, alignItems: "flex-end", alignSelf: "stretch", paddingVertical: 8 }}>
      <SkeletonBlock width="45%" height={14} />
      <SkeletonBlock width="60%" height={34} />
      <SkeletonBlock width="100%" height={72} radius={24} />
    </View>
  );
}

/** The line of a shipping company while it loads. After six seconds `onRetry` offers to ask again. */
export function CompanyLoading({ label = "جارٍ جلب شركة الشحن", onRetry, testID = "company-loading" }: { label?: string; onRetry?: () => void; testID?: string }) {
  const slow = useSlowFlag(6000) && !!onRetry;
  return (
    <View {...busy(label, testID)} accessible={!slow} style={{ flexDirection: "row-reverse", alignItems: "center", gap: 13, alignSelf: "stretch", minHeight: 48 }}>
      <SkeletonBlock width={48} height={42} radius={18} />
      <View style={{ flex: 1, minWidth: 0, alignItems: "flex-end" }}><SkeletonBlock width="55%" height={16} /></View>
      {slow && <LeafButton kind="second" size="small" label="أعد المحاولة" onPress={onRetry!} />}
    </View>
  );
}

function useSlowFlag(ms: number) {
  const [slow, setSlow] = useState(false);
  useEffect(() => { const id = setTimeout(() => setSlow(true), ms); return () => clearTimeout(id); }, [ms]);
  return slow;
}

export { SkeletonBlock };
