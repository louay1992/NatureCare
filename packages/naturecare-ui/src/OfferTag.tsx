// A small promotional tag for a store offer or a new item («مميّز», «جديد», «كمية محدودة»). It is not a status badge:
// status keeps the four meanings of MeaningBadge. The tag stays on one line (the label shrinks inside a chip that does
// not), carries its word for every reader and an optional icon from the app's own icon set. Tags never animate: they
// are read with the card, and the card is what arrives.
import React, { type ReactNode } from "react";
import { Text, View, type StyleProp, type ViewStyle } from "react-native";
import { useUITheme } from "./theme";

export type OfferTagTone = "gold" | "brand" | "attention";

export function OfferTag({ label, tone, icon, accessibilityLabel, testID, style }: {
  label: string; tone: OfferTagTone; icon?: ReactNode; accessibilityLabel?: string; testID?: string; style?: StyleProp<ViewStyle>;
}) {
  const theme = useUITheme();
  const c = {
    gold: { ink: theme.goldInk, fill: theme.goldSoft, line: theme.gold },
    brand: { ink: theme.brand, fill: theme.brandSoft, line: theme.brandSoft },
    attention: { ink: theme.warning, fill: theme.warningSoft, line: theme.warningSoft },
  }[tone];
  return (
    <View testID={testID} accessible accessibilityRole="text" accessibilityLabel={accessibilityLabel ?? label}
      style={[{ flexDirection: "row-reverse", alignItems: "center", gap: 4, alignSelf: "flex-end", flexShrink: 0, maxWidth: "100%",
        minHeight: 24, paddingHorizontal: 8, borderRadius: 999, borderWidth: 1, borderColor: c.line, backgroundColor: c.fill }, style]}>
      {icon}
      <Text numberOfLines={1} maxFontSizeMultiplier={1.4}
        style={{ flexShrink: 1, color: c.ink, fontFamily: theme.font.bold, fontWeight: theme.font.bold ? undefined : "700",
          fontSize: Math.round(12 * (theme.textScale ?? 1)), lineHeight: Math.round(18 * (theme.textScale ?? 1)), writingDirection: "rtl", textAlign: "right" }}>
        {label}
      </Text>
    </View>
  );
}
