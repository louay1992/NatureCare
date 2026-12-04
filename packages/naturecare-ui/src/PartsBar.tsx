// Where one amount is, in parts that always add up to it (a prize: still held, paid out, returned), on a light
// surface. A bar split by value, then one line per part: its mark, its name and its figure. Each part has its own mark
// shape as well as its own colour (a square for what is held, a disc for what was paid, a ring for what came back), and
// every part is written out, so colour is never the only signal. It is a statement to read: it does not animate.
import React from "react";
import { View } from "react-native";
import { T } from "./internal";
import { useUITheme } from "./theme";

export type AmountPart = { key: string; label: string; value: number; text: string; tone: "held" | "paid" | "returned" };

export function PartsBar({ parts, label, testID }: {
  parts: AmountPart[];
  /** What the whole amount is («جائزة التحدّي 500,000 ل.س»), said before the parts. */
  label: string;
  testID?: string;
}) {
  const theme = useUITheme();
  const total = parts.reduce((sum, part) => sum + Math.max(0, part.value), 0);
  const color = { held: theme.gold, paid: theme.brandFill ?? theme.brand, returned: theme.inkSoft } as const;
  const live = parts.filter((part) => part.value > 0);
  return (
    <View testID={testID} style={{ gap: 10 }}>
      <View accessible accessibilityRole="image" accessibilityLabel={`${label}: ${parts.map((part) => `${part.label} ${part.text}`).join("، ")}`}
        style={{ flexDirection: "row-reverse", height: 10, borderRadius: 5, overflow: "hidden", backgroundColor: theme.line, gap: live.length > 1 ? 2 : 0 }}>
        {total > 0 && live.map((part) => (
          <View key={part.key} style={{ flexGrow: part.value, flexBasis: 0, minWidth: 4, backgroundColor: color[part.tone] }} />
        ))}
      </View>
      <View style={{ gap: 4 }}>
        {parts.map((part) => (
          <View key={part.key} style={{ flexDirection: "row-reverse", alignItems: "center", flexWrap: "wrap", columnGap: 12, opacity: part.value > 0 ? 1 : 0.62 }}>
            <View style={{ flexDirection: "row-reverse", alignItems: "center", gap: 8, flexGrow: 1, flexShrink: 1 }}>
              <View importantForAccessibility="no" aria-hidden style={part.tone === "returned"
                ? { width: 10, height: 10, borderRadius: 5, borderWidth: 2, borderColor: color.returned }
                : { width: 10, height: 10, borderRadius: part.tone === "paid" ? 5 : 2, backgroundColor: color[part.tone] }} />
              <T size={13} color={theme.inkSoft} style={{ flexShrink: 1 }}>{part.label}</T>
            </View>
            <T size={14} bold style={{ fontVariant: ["tabular-nums"], textAlign: "left" }}>{part.text}</T>
          </View>
        ))}
      </View>
    </View>
  );
}
