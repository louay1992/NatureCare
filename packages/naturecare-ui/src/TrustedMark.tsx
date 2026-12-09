// «زبون دائم وموثوق» (server 20261206110000): two or more of the customer's other orders were delivered. Two forms, one
// look, in the "done" colours of the app's theme (the console shows the same words in its own green):
//   - "chip" on an order card: a check in a ring and «زبون دائم وموثوق».
//   - "icon" beside the name on compact and dense cards (owner's review, 8 December 2026: the chip took a whole row):
//     the glyph alone in a 24 box, its words read by screen readers.
//   - "notice" in the order: the larger glyph, the words, and «استلم طلبين أو أكثر من قبل.».
// The owner wrote it with ✔️; the check is drawn by StateGlyph instead of an emoji, so it looks the same on every phone and
// keeps to the kit's icons. Screen readers hear the words once; the glyph is hidden from them.
//
// Motion map: StateGlyph draws the ring (260ms) and then the check (220ms), ease.out, once, when the mark appears; play
// false waits until the card is on screen. Reduced motion: the glyph is drawn complete from the start. Nothing loops.
import React from "react";
import { View } from "react-native";
import { StateGlyph } from "./StateGlyph";
import { meaningColors, useUITheme } from "./theme";
import { T, rtlRow } from "./internal";
import { TRUSTED_CUSTOMER, TRUSTED_CUSTOMER_HINT } from "./duplicate";

export function TrustedMark({ trusted, variant = "chip", hint = TRUSTED_CUSTOMER_HINT, play = true, testID }: {
  /** isTrustedCustomer(order); nothing renders when false. */
  trusted: boolean;
  variant?: "chip" | "icon" | "notice";
  /** The notice's second line. */
  hint?: string;
  /** False while the card is off screen, so its check waits to be seen. */
  play?: boolean;
  testID?: string;
}) {
  const theme = useUITheme();
  if (!trusted) return null;
  const { ink, fill } = meaningColors(theme, "done");
  if (variant === "icon") {
    return (
      <View testID={testID} accessible accessibilityRole="image" accessibilityLabel={TRUSTED_CUSTOMER}
        style={{ width: 24, height: 24, alignItems: "center", justifyContent: "center", flexShrink: 0 }}>
        <StateGlyph meaning="done" size={18} play={play} />
      </View>
    );
  }
  if (variant === "chip") {
    return (
      <View testID={testID} accessible accessibilityRole="text" accessibilityLabel={TRUSTED_CUSTOMER}
        style={{ ...rtlRow, alignSelf: "flex-end", alignItems: "center", gap: 5, maxWidth: "100%", minHeight: 26, paddingHorizontal: 9,
          paddingVertical: 2, borderRadius: theme.radius.sm, backgroundColor: fill, borderWidth: 1, borderColor: ink }}>
        <StateGlyph meaning="done" size={15} play={play} />
        <T bold size={12} color={ink} numberOfLines={1} style={{ flexShrink: 1 }}>{TRUSTED_CUSTOMER}</T>
      </View>
    );
  }
  return (
    <View testID={testID} accessible accessibilityRole="text" accessibilityLabel={`${TRUSTED_CUSTOMER}. ${hint}`}
      style={{ ...rtlRow, alignItems: "center", gap: 12, padding: theme.density === "compact" ? 12 : 14, borderRadius: theme.radius.md,
        backgroundColor: fill, borderWidth: 1, borderColor: ink }}>
      <StateGlyph meaning="done" size={28} play={play} />
      <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
        <T bold size={15} color={ink}>{TRUSTED_CUSTOMER}</T>
        <T size={13} color={theme.ink}>{hint}</T>
      </View>
    </View>
  );
}
