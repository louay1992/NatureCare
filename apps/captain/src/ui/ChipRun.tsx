// Choices side by side that run past the edge when they are many. They begin at the right, and the chosen one is always in view.
import React, { useEffect, useRef, useState } from "react";
import { ScrollView, View, type LayoutRectangle } from "react-native";
import { Chip, useGutter } from "@naturecare/ui";

export function ChipRun<K extends string>({ items, value, onChange, label, role = "tab" }: { items: { key: K; label: string }[]; value: K; onChange: (key: K) => void; label: string; role?: "tab" | "radio" }) {
  const side = useGutter(), scroll = useRef<React.ElementRef<typeof ScrollView>>(null), room = useRef({ view: 0, full: 0, at: 0 });
  const [boxes, setBoxes] = useState<Record<string, LayoutRectangle>>({});
  const chosen = boxes[value];
  useEffect(() => {
    const { view, full, at } = room.current;
    if (!chosen || !view || full <= view) return;
    const to = Math.max(0, Math.min(full - view, chosen.x < at + 40 ? chosen.x - 40 : chosen.x + chosen.width > at + view - 40 ? chosen.x + chosen.width - view + 40 : at));
    if (to !== at) scroll.current?.scrollTo({ x: to, animated: true });
  }, [chosen]);
  return (
    <ScrollView ref={scroll} horizontal showsHorizontalScrollIndicator={false} accessibilityRole={role === "radio" ? "radiogroup" : "tablist"} accessibilityLabel={label} keyboardShouldPersistTaps="handled" scrollEventThrottle={32} style={{ marginHorizontal: -side, flexGrow: 0 }}
      onScroll={(event) => { room.current.at = event.nativeEvent.contentOffset.x; }} onLayout={(event) => { room.current.view = event.nativeEvent.layout.width; }}
      onContentSizeChange={(width) => { const first = !room.current.full, past = width - room.current.view; room.current.full = width; if (first && past > 0) { scroll.current?.scrollToEnd({ animated: false }); room.current.at = past; } }}
      contentContainerStyle={{ flexGrow: 1, flexDirection: "row-reverse", gap: 8, paddingHorizontal: side }}>
      {items.map((item) => (
        <View key={item.key} onLayout={(event) => { const box = event.nativeEvent.layout; setBoxes((was) => (was[item.key]?.x === box.x && was[item.key]?.width === box.width ? was : { ...was, [item.key]: box })); }}>
          <Chip role={role} label={item.label} on={item.key === value} onPress={() => onChange(item.key)} />
        </View>
      ))}
    </ScrollView>
  );
}
