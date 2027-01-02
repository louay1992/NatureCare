// A small promotional tag for a store offer or a new item («مميّز», «جديد», «كمية محدودة»). It is not a status badge:
// status keeps the four meanings of MeaningBadge. The tag stays on one line (the label shrinks inside a chip that does
// not), carries its word for every reader and an optional icon from the app's own icon set. Tags never animate: they
// are read with the card, and the card is what arrives.
// `small` is the tag laid over a product's picture (the catalogue's rankings, 7 December 2026): a shorter chip that
// grows less with the font, so «الأكثر طلباً» stays whole inside a narrow card's corner at the larger text sizes.
import React, { type ReactNode } from "react";
import { View, type StyleProp, type ViewStyle } from "react-native";
import { Text } from "./internal";
import { useUITheme, type UITheme } from "./theme";
import { isLight } from "./color";
import { readableInk } from "./offer";

// `deal`: a time-limited discount («−20%», «خصم 10,000»), the one solid tag of the set: the theme's gold itself, with
// whichever ink reads better on it (the themes' golds run from pale yellow to graphite).
export type OfferTagTone = "gold" | "brand" | "attention" | "deal";
export type OfferTagSize = "regular" | "small";

const sizes = {
  regular: { height: 24, padding: 8, gap: 4, font: 12, line: 18, grow: 1.4 },
  small: { height: 20, padding: 6, gap: 3, font: 11, line: 15, grow: 1.2 },
} as const;

/** The tag's colours for its tone (an icon drawn beside the word takes `ink`). */
export function offerTagColors(theme: UITheme, tone: OfferTagTone) {
  return {
    gold: { ink: theme.goldInk, fill: theme.goldSoft, line: theme.gold },
    brand: { ink: theme.brand, fill: theme.brandSoft, line: theme.brandSoft },
    attention: { ink: theme.warning, fill: theme.warningSoft, line: theme.warningSoft },
    deal: { ink: dealInk(theme), fill: theme.gold, line: theme.gold },
  }[tone];
}

function dealInk(theme: UITheme) {
  // The kit's deep green, a shade deeper than the ink so a mid-grey gold still reads at 4.5:1.
  const dark = theme.onGold && !isLight(theme.onGold) ? theme.onGold : "#0d2116";
  return readableInk(theme.gold, dark, "#fffaf0");
}

export function OfferTag({ label, tone, icon, size = "regular", accessibilityLabel, testID, style }: {
  label: string; tone: OfferTagTone; icon?: ReactNode; size?: OfferTagSize; accessibilityLabel?: string; testID?: string; style?: StyleProp<ViewStyle>;
}) {
  const theme = useUITheme();
  const c = offerTagColors(theme, tone);
  const s = sizes[size];
  const scale = theme.textScale ?? 1;
  return (
    <View testID={testID} accessible accessibilityRole="text" accessibilityLabel={accessibilityLabel ?? label}
      style={[{ flexDirection: "row-reverse", alignItems: "center", gap: s.gap, alignSelf: "flex-end", flexShrink: 0, maxWidth: "100%",
        minHeight: s.height, paddingHorizontal: s.padding, borderRadius: 999, borderWidth: 1, borderColor: c.line, backgroundColor: c.fill }, style]}>
      {icon}
      <Text numberOfLines={1} maxFontSizeMultiplier={s.grow}
        style={{ flexShrink: 1, color: c.ink, fontFamily: theme.font.bold, fontWeight: theme.font.bold ? theme.font.boldWeight : "700",
          fontSize: Math.round(s.font * scale), lineHeight: Math.round(s.line * scale), writingDirection: "rtl", textAlign: "right" }}>
        {label}
      </Text>
    </View>
  );
}
