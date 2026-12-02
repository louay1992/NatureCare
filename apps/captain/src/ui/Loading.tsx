// Content-shaped loading for every captain screen (owner batch, 1 December 2026): cards, rows and amounts in the
// place of what is coming, with the shared kit's right-to-left sweep. Screen readers hear one busy label instead of
// the placeholder shapes. Reduced motion keeps the shapes without the sweep.
import React, { useEffect, useState } from "react";
import { Pressable, View } from "react-native";
import { SkeletonBlock, SkeletonCard } from "@naturecare/ui";
import { NatureLogoLoader, useDelayedFlag } from "./ShippingMotion";
import { Text, useTheme } from "./primitives";

type Props = { label: string; count?: number; lines?: number; amount?: boolean; testID?: string };

/** A list of order, ledger or record cards that is loading. */
export function ListLoading({ label, count = 3, lines = 2, amount = true, testID = "list-loading" }: Props) {
  return (
    <View testID={testID} accessible accessibilityRole="progressbar" accessibilityLabel={label} accessibilityState={{ busy: true }}
      accessibilityLiveRegion="polite" style={{ gap: 10, alignSelf: "stretch" }}>
      {Array.from({ length: count }, (_, i) => <SkeletonCard key={i} lines={lines} amount={amount} />)}
    </View>
  );
}

/** A summary that is loading: a headline amount and its detail lines. */
export function SummaryLoading({ label, testID = "summary-loading" }: { label: string; testID?: string }) {
  return (
    <View testID={testID} accessible accessibilityRole="progressbar" accessibilityLabel={label} accessibilityState={{ busy: true }}
      accessibilityLiveRegion="polite" style={{ gap: 10, alignItems: "flex-end", alignSelf: "stretch" }}>
      <SkeletonBlock width="45%" height={14} />
      <SkeletonBlock width="60%" height={30} />
      <SkeletonBlock width="100%" height={72} />
    </View>
  );
}

/**
 * The shipping-company line while it loads: a 40% x 14 skeleton plus the emblem's gold ring redrawing (`fetch`, 20dp).
 * The ring appears only after 400ms (kept 600ms) so a fast answer shows no flash; after 6s `onRetry` offers a retry.
 */
export function CompanyLoading({ label = "جارٍ جلب شركة الشحن", onRetry, testID = "company-loading" }: { label?: string; onRetry?: () => void; testID?: string }) {
  const { colors } = useTheme();
  const ring = useDelayedFlag(true);
  const slow = useSlowFlag(6000);
  return (
    <View testID={testID} accessible={!(slow && onRetry)} accessibilityRole="progressbar" accessibilityLabel={label} accessibilityState={{ busy: true }}
      accessibilityLiveRegion="polite" style={{ flexDirection: "row", alignItems: "center", gap: 10, alignSelf: "stretch", minHeight: 24 }}>
      <View style={{ width: 20, height: 20 }}>{ring ? <NatureLogoLoader variant="fetch" size={20} label={label} /> : null}</View>
      <SkeletonBlock width="40%" height={14} />
      {slow && onRetry ? (
        <Pressable accessibilityRole="button" accessibilityLabel="إعادة المحاولة" onPress={onRetry} hitSlop={12}
          style={{ minHeight: 44, minWidth: 44, justifyContent: "center", paddingHorizontal: 8 }}>
          <Text style={{ color: colors.primary, fontWeight: "700" }}>إعادة المحاولة</Text>
        </Pressable>
      ) : null}
    </View>
  );
}

function useSlowFlag(ms: number) {
  const [slow, setSlow] = useState(false);
  useEffect(() => { const id = setTimeout(() => setSlow(true), ms); return () => clearTimeout(id); }, [ms]);
  return slow;
}

export { SkeletonBlock };
