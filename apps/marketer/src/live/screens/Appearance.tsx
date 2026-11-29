import React, { useState } from "react";
import { Pressable, StyleSheet, View } from "react-native";
import { Check, SwatchBook } from "lucide-react-native";
import Animated, { FadeIn, ReduceMotion } from "react-native-reanimated";
import { MotionIcon } from "../../design/MotionIcon";
import { Banner, Button, Txt } from "../../design/kit";
import { accentInk, schemes, themeNames, type ThemeName } from "../../design/palettes";
import { radius, space, touch } from "../../design/tokens";
import { rtlRow, Sheet } from "../storefront/controls";

export function Appearance({ current, preview, save, close }: {
  current: ThemeName; preview: (name: ThemeName) => void; save: (name: ThemeName) => Promise<void>; close: () => void;
}) {
  const [chosen, setChosen] = useState(current);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const { palette } = schemes[chosen];
  async function done() {
    setBusy(true);
    setFailed(false);
    try { await save(chosen); }
    catch { setFailed(true); setBusy(false); }
  }
  return (
    <Sheet title="مظهر التطبيق" onClose={() => { if (!busy) close(); }}>
      <Animated.View key={chosen} entering={FadeIn.duration(210).reduceMotion(ReduceMotion.System)}
        style={[styles.preview, { backgroundColor: palette.ivory, borderColor: palette.line }]}>
        <View style={[styles.previewCard, { backgroundColor: palette.brand }]}>
          <SwatchBook size={18} color={palette.onBrand} />
          <Txt kind="small" style={{ color: palette.onBrand }}>معاينة {schemes[chosen].label}</Txt>
        </View>
        <Txt kind="caption" style={[styles.previewButton, { color: accentInk(chosen), backgroundColor: palette.gold }]}>إجراء رئيسي</Txt>
      </Animated.View>
      {themeNames.map((name) => (
        <Pressable key={name} accessibilityRole="radio" accessibilityLabel={schemes[name].label}
          accessibilityState={{ checked: name === chosen, disabled: busy }} disabled={busy}
          onPress={() => { setChosen(name); preview(name); }}
          style={[styles.row, { borderColor: name === chosen ? palette.brand : palette.line }]}>
          {({ pressed }) => <>
            <View style={styles.dabs}>
              {schemes[name].swatches.map((hex, index) => <View key={hex} style={{ flex: [6, 3, 1][index], backgroundColor: hex }} />)}
            </View>
            <Txt kind="small" style={styles.name}>{schemes[name].label}</Txt>
            {name === chosen && <MotionIcon icon={Check} size={18} color={palette.brand} pressed={pressed} selected />}
          </>}
        </Pressable>
      ))}
      {failed && <Banner tone="danger" message="تعذّر حفظ المظهر على هذا الهاتف. حاولي مجدداً." />}
      <Button title="اعتماد المظهر" loading={busy} onPress={() => void done()} />
    </Sheet>
  );
}

const styles = StyleSheet.create({
  preview: { ...rtlRow, justifyContent: "space-between", gap: space.md, padding: space.md, borderWidth: 1, borderRadius: radius.md },
  previewCard: { ...rtlRow, gap: space.xs, borderRadius: radius.sm, padding: space.sm },
  previewButton: { borderRadius: radius.pill, paddingHorizontal: space.sm, paddingVertical: space.xs },
  row: { ...rtlRow, minHeight: touch, borderRadius: radius.md, borderWidth: 1, padding: space.sm, gap: space.md },
  dabs: { width: 84, height: 25, flexDirection: "row-reverse", borderRadius: radius.pill, overflow: "hidden" },
  name: { flex: 1 },
});
