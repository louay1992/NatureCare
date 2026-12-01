// Content-shaped loading for every captain screen (owner batch, 1 December 2026): cards, rows and amounts in the
// place of what is coming, with the shared kit's right-to-left sweep. Screen readers hear one busy label instead of
// the placeholder shapes. Reduced motion keeps the shapes without the sweep.
import React from "react";
import { View } from "react-native";
import { SkeletonBlock, SkeletonCard } from "@naturecare/ui";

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

export { SkeletonBlock };
