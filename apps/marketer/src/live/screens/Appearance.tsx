import React, { useRef, useState } from "react";
import { Pressable, StyleSheet, View } from "react-native";
import { Check, Package } from "lucide-react-native";
import Animated, { ReduceMotion, ZoomIn } from "react-native-reanimated";
import { Banner, Button, Card, Chip, Field, Txt } from "../../design/kit";
import { schemes, themeNames } from "../../design/palettes";
import { cornerStyles, defaultAppearance, textSizes, type AppearanceOptions } from "../../design/appearance";
import { themedStyles, usePalette } from "../../design/Theme";
import { radius, space, touch } from "../../design/tokens";
import { formatMoney } from "../../design/format";
import { rtlRow, Sheet } from "../storefront/controls";
import { ChangesBar, ChangesReview } from "../storefront/ChangesBar";
import type { Change } from "../storefront/changes";

export function Appearance({ current, preview, save, close }: {
  current: AppearanceOptions;
  preview: (value: AppearanceOptions) => void;
  save: (value: AppearanceOptions) => Promise<void>;
  close: () => void;
}) {
  const color = usePalette();
  const styles = useStyles();
  const [draft, setDraft] = useState(current);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const [reviewing, setReviewing] = useState(false);
  const [sample, setSample] = useState("ناتشر كير");
  const [samplePressed, setSamplePressed] = useState(false);
  const saving = useRef(false);
  const changes: Change[] = [
    { key: "theme", label: "الألوان", before: schemes[current.theme].label, after: schemes[draft.theme].label },
    { key: "textSize", label: "حجم النص", before: textSizes[current.textSize], after: textSizes[draft.textSize] },
    { key: "corners", label: "الحواف", before: cornerStyles[current.corners], after: cornerStyles[draft.corners] },
  ].filter((change) => change.before !== change.after);
  const changed = changes.length > 0;
  function update(value: AppearanceOptions) {
    setDraft(value);
    setFailed(false);
    preview(value);
  }
  // Discarding returns the live preview to what is applied; the sheet stays open for another try.
  function discard() {
    setReviewing(false);
    update(current);
  }
  function undo(key: string) {
    const next = { ...draft, [key]: current[key as keyof AppearanceOptions] };
    update(next);
    if (!(["theme", "textSize", "corners"] as const).some((k) => next[k] !== current[k])) setReviewing(false);
  }
  async function apply() {
    if (!changed || saving.current) return false;
    saving.current = true;
    setBusy(true);
    setFailed(false);
    try { await save(draft); return true; }
    catch { setFailed(true); return false; }
    finally { saving.current = false; setBusy(false); }
  }
  return (
    <>
    <Sheet title="مظهر التطبيق" busy={busy} onClose={close} footer={changed
      ? <ChangesBar count={changes.length} discard={discard} review={() => setReviewing(true)} disabled={busy} />
      : <Txt kind="caption" tone="soft" style={styles.idle}>تظهر المعاينة فوراً، ولا يُعتمد شيء قبل مراجعة التغييرات.</Txt>}>
      <View style={styles.preview}>
        {draft.theme === "night" && <Animated.View pointerEvents="none" entering={ZoomIn.duration(360).reduceMotion(ReduceMotion.System)}
          style={styles.nightReveal} />}
        <Txt kind="small" tone="soft">{`معاينة ${schemes[draft.theme].label}`}</Txt>
        <Card style={styles.previewCard}>
          <View style={styles.previewIcon}><Package size={23} color={color.brand} aria-hidden /></View>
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
      <View style={styles.options}>
        <Button title="استعادة الافتراضي" variant="ghost" small disabled={busy} onPress={() => update(defaultAppearance)} />
      </View>
    </Sheet>
    {reviewing && <ChangesReview changes={changes} undo={undo} apply={apply} discard={discard} close={() => setReviewing(false)}
      applyTitle="اعتماد المظهر" busy={busy} error={failed ? "تعذّر حفظ المظهر على هذا الهاتف. حاولي مجدداً." : undefined}
      note="المعاينة تعرض المظهر الجديد الآن، لكنه لا يُحفظ قبل الاعتماد."
      visual={(change, side) => change.key === "theme" ? <View style={styles.mini} aria-hidden>
        {schemes[side === "before" ? current.theme : draft.theme].swatches.map((hex, index) => <View key={hex} style={{ flex: [6, 3, 1][index], backgroundColor: hex }} />)}
      </View> : null} />}
    </>
  );
}

const useStyles = themedStyles((color, corners) => StyleSheet.create({
  preview: { padding: space.md, gap: space.sm, backgroundColor: color.surfaceAlt, borderRadius: corners.lg, overflow: "hidden" },
  nightReveal: { position: "absolute", width: 276, height: 276, borderRadius: 138, right: -95, top: -136, backgroundColor: color.heroTo },
  previewCard: { ...rtlRow, gap: space.md },
  previewIcon: { width: 48, height: 48, alignItems: "center", justifyContent: "center", borderRadius: corners.md, backgroundColor: color.brandSoft },
  flex: { flex: 1, minWidth: 0 },
  options: { ...rtlRow, gap: space.sm, flexWrap: "wrap" },
  swatch: { minWidth: 125, minHeight: touch, flexBasis: "41%", flexGrow: 1, padding: space.sm,
    borderRadius: corners.md, borderWidth: 2, borderColor: color.lineStrong, gap: space.xs },
  selected: { borderColor: color.brand, backgroundColor: color.brandSoft },
  dabs: { height: 20, flexDirection: "row-reverse", borderRadius: radius.pill, overflow: "hidden", borderWidth: 1, borderColor: color.lineStrong },
  pressed: { opacity: 0.70 },
  swatchTitle: { ...rtlRow, gap: space.xs },
  idle: { textAlign: "center", paddingVertical: space.xs },
  mini: { width: 34, height: 14, flexDirection: "row-reverse", borderRadius: radius.pill, overflow: "hidden", borderWidth: 1, borderColor: color.lineStrong },
}));
