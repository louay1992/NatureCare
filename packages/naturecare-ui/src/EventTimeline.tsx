// What happened to a request, newest first, as a rail of events (who, when, a note). One entrance for the whole list:
// the rows are simply there (a list opened many times never staggers). The newest event's node is the filled one.
// Right to left: the rail is on the right.
import React from "react";
import { View } from "react-native";
import { T } from "./internal";
import { meaningColors, useUITheme, type Meaning } from "./theme";

export type TimelineItem = { key: string; title: string; meta?: string; note?: string | null; meaning?: Meaning };

export function EventTimeline({ items, testID }: { items: TimelineItem[]; testID?: string }) {
  const theme = useUITheme();
  return (
    <View testID={testID} accessibilityRole="list">
      {items.map((item, index) => {
        const colour = meaningColors(theme, item.meaning ?? "info");
        const first = index === 0, last = index === items.length - 1;
        return (
          <View key={item.key} accessible accessibilityLabel={[item.title, item.meta, item.note].filter(Boolean).join("، ")}
            style={{ flexDirection: "row-reverse", gap: 12, minHeight: 48 }}>
            <View style={{ width: 18, alignItems: "center" }}>
              <View style={{ width: 2, height: 6, backgroundColor: first ? "transparent" : theme.line }} />
              <View style={{ width: first ? 14 : 10, height: first ? 14 : 10, borderRadius: 7, backgroundColor: first ? colour.ink : theme.surface,
                borderWidth: first ? 3 : 2, borderColor: first ? colour.fill : colour.ink }} />
              {!last && <View style={{ width: 2, flex: 1, backgroundColor: theme.line }} />}
            </View>
            <View style={{ flex: 1, minWidth: 0, paddingBottom: last ? 0 : 14, gap: 1 }}>
              <T size={14} bold={first}>{item.title}</T>
              {!!item.meta && <T size={12} color={theme.inkSoft}>{item.meta}</T>}
              {!!item.note && <T size={13} color={theme.inkSoft} selectable>{item.note}</T>}
            </View>
          </View>
        );
      })}
    </View>
  );
}
