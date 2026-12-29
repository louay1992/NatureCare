import React, { useState } from "react";
import { Pressable, StyleSheet, View } from "react-native";
import { Check, Package } from "lucide-react-native";
import Animated, { ReduceMotion, ZoomIn } from "react-native-reanimated";
import { useDraft } from "@naturecare/ui";
import { Banner, Button, Card, Chip, Field, Txt } from "../../design/kit";
import { JasmineIcon } from "../../design/JasmineIcon";
import { schemes, themeNames } from "../../design/palettes";
import { cornerStyles, interfaceStyles, defaultAppearance, textSizes, type AppearanceOptions } from "../../design/appearance";
import { themedStyles, usePalette } from "../../design/Theme";
import { continuous, motion, radius, space, touch } from "../../design/tokens";
import { formatMoney } from "../../design/format";
import { rtlRow } from "../storefront/controls";
import { DraftSheet } from "../storefront/DraftSheet";
import { appearanceFields } from "../storefront/draftFields";
import { IconStyleCards, IconStyleMini } from "./IconStyleCards";
import type { BagShape } from "../../design/icons/bag";

export function Appearance({ current, preview, save, close, cartShape = "bag" }: {
  current: AppearanceOptions;
  preview: (value: AppearanceOptions) => void;
  save: (value: AppearanceOptions) => Promise<void>;
  close: () => void;
  /** The cart shape she chose in «تفضيلات العرض»: the icon style previews use it. */
  cartShape?: BagShape;
}) {
  const color = usePalette();
  const styles = useStyles();
  const [sample, setSample] = useState("ناتشر كير");
  const [samplePressed, setSamplePressed] = useState(false);
  // Every choice previews at once; discarding or undoing returns the preview to what is applied.
  const appearance = useDraft(current, appearanceFields, { save, onChange: preview, fallbackError: "تعذّر حفظ المظهر لحسابك، وبقي المظهر السابق كما هو. أعيدي المحاولة." });
  const draft = appearance.draft;
  const busy = appearance.busy;
  const update = appearance.set;
  return (
    <DraftSheet title="مظهر التطبيق" draft={appearance} onClose={close} applyTitle="اعتماد المظهر" onLeaving={() => preview(current)}
      idle="تظهر المعاينة فوراً، ولا يُعتمد شيء قبل مراجعة التغييرات."
      note="المعاينة تعرض المظهر الجديد الآن، لكنه لا يُحفظ قبل الاعتماد."
      visual={(change, side) => change.key === "theme" ? <View style={styles.mini} aria-hidden>
        {schemes[side === "before" ? current.theme : draft.theme].swatches.map((hex, index) => <View key={hex} style={{ flex: [6, 3, 1][index], backgroundColor: hex }} />)}
      </View> : change.key === "icons" ? <IconStyleMini style={side === "before" ? current.icons : draft.icons} /> : null}>
      <Txt kind="heading" accessibilityRole="header">تصميم الواجهة</Txt>
      <View style={styles.options} accessibilityRole="radiogroup" accessibilityLabel="تصميم الواجهة">
        {(["original", "jasmine"] as const).map((style) => {
          const selected = (draft.interfaceStyle ?? "jasmine") === style;
          return <Pressable key={style} accessibilityRole="radio" accessibilityLabel={interfaceStyles[style]} aria-checked={selected}
            accessibilityState={{ checked: selected, disabled: busy }} disabled={busy}
            onPress={() => update({ ...draft, interfaceStyle: style === "original" ? style : undefined })}
            style={({ pressed }) => [styles.swatch, styles.swatchTitle, selected && styles.selected, pressed && styles.pressed]}>
            {style === "jasmine" ? <JasmineIcon name="jasmine" size={32} /> : <Package size={25} color={color.brand} aria-hidden />}
            <Txt style={styles.flex}>{interfaceStyles[style]}</Txt>
            {selected && <Check size={16} color={color.brand} aria-hidden />}
          </Pressable>;
        })}
      </View>
      <View style={styles.preview}>
        {draft.theme === "night" && <Animated.View pointerEvents="none" entering={ZoomIn.duration(motion.slow).reduceMotion(ReduceMotion.System)}
          style={styles.nightReveal} />}
        <Txt kind="small" tone="soft">{`معاينة ${schemes[draft.theme].label}`}</Txt>
        <Card style={styles.previewCard}>
          <View style={styles.previewIcon}>{draft.interfaceStyle === "original" ? <Package size={23} color={color.brand} aria-hidden /> : <JasmineIcon name="package" size={28} />}</View>
          <View style={styles.flex}>
            <Txt kind="heading">بطاقة المنتج</Txt>
            <Txt tone="brand">{formatMoney(45000)}</Txt>
          </View>
        </Card>
        <Field label="جرّبي الكتابة بهذا المظهر" value={sample} onChangeText={setSample} editable={!busy} maxLength={70} />
        <Button title="جرّبي الزر" disabled={busy} onPress={() => setSamplePressed(!samplePressed)} />
        {samplePressed && <Banner tone="success" message="هكذا تظهر رسالة التأكيد في المظهر المختار." />}
      </View>
      <Txt kind="heading" accessibilityRole="header">الألوان</Txt>
      <View style={styles.options} accessibilityRole="radiogroup" accessibilityLabel="الألوان">
        {themeNames.map((theme) => {
          const selected = theme === draft.theme;
          return <Pressable key={theme} accessibilityRole="radio" accessibilityLabel={schemes[theme].label} aria-checked={selected}
            accessibilityState={{ checked: selected, disabled: busy }} disabled={busy} onPress={() => update({ ...draft, theme })}
            style={({ pressed }) => [styles.swatch, selected && styles.selected, pressed && styles.pressed]}>
            <View style={styles.dabs} aria-hidden>
              {schemes[theme].swatches.map((hex, index) => <View key={hex} style={{ flex: [6, 3, 1][index], backgroundColor: hex }} />)}
            </View>
            <View style={styles.swatchTitle}>
              <Txt kind="small" style={styles.flex}>{schemes[theme].label}</Txt>
              {selected && <Check size={16} strokeWidth={2.4} color={color.brand} aria-hidden />}
            </View>
          </Pressable>;
        })}
      </View>
      <Txt kind="heading" accessibilityRole="header">حجم النص</Txt>
      <View style={styles.options} accessibilityRole="radiogroup" accessibilityLabel="حجم النص">
        {(Object.keys(textSizes) as AppearanceOptions["textSize"][]).map((textSize) =>
          <Chip key={textSize} title={textSizes[textSize]} radio active={draft.textSize === textSize}
            disabled={busy} onPress={() => update({ ...draft, textSize })} />)}
      </View>
      <Txt kind="heading" accessibilityRole="header">حواف البطاقات والحقول</Txt>
      <View style={styles.options} accessibilityRole="radiogroup" accessibilityLabel="حواف البطاقات والحقول">
        {(Object.keys(cornerStyles) as AppearanceOptions["corners"][]).map((corners) =>
          <Chip key={corners} title={cornerStyles[corners]} radio active={draft.corners === corners}
            disabled={busy} onPress={() => update({ ...draft, corners })} />)}
      </View>
      <IconStyleCards value={draft.icons} saved={current.icons} busy={busy} cartShape={cartShape} onChange={(icons) => update({ ...draft, icons })} />
      <View style={styles.options}>
        <Button title="استعادة الافتراضي" variant="ghost" small disabled={busy} onPress={() => update(defaultAppearance)} />
      </View>
    </DraftSheet>
  );
}

const useStyles = themedStyles((color, corners) => StyleSheet.create({
  preview: { padding: space.md, gap: space.sm, backgroundColor: color.surfaceAlt, borderRadius: corners.lg, ...continuous, overflow: "hidden" },
  nightReveal: { position: "absolute", width: 276, height: 276, borderRadius: 138, right: -95, top: -136, backgroundColor: color.heroTo },
  previewCard: { ...rtlRow, gap: space.md },
  previewIcon: { width: 48, height: 48, alignItems: "center", justifyContent: "center", borderRadius: corners.md, ...continuous, backgroundColor: color.brandSoft },
  flex: { flex: 1, minWidth: 0 },
  options: { ...rtlRow, gap: space.sm, flexWrap: "wrap" },
  swatch: { minWidth: 125, minHeight: touch, flexBasis: "41%", flexGrow: 1, padding: space.sm,
    borderRadius: corners.md, ...continuous, borderWidth: 2, borderColor: color.lineStrong, gap: space.xs },
  selected: { borderColor: color.brand, backgroundColor: color.brandSoft },
  dabs: { height: 20, flexDirection: "row-reverse", borderRadius: radius.pill, overflow: "hidden", borderWidth: 1, borderColor: color.lineStrong },
  pressed: { opacity: 0.70 },
  swatchTitle: { ...rtlRow, gap: space.xs },
  mini: { width: 34, height: 14, flexDirection: "row-reverse", borderRadius: radius.pill, overflow: "hidden", borderWidth: 1, borderColor: color.lineStrong },
}));
