import React, { useRef, useState } from "react";
import { StyleSheet, Switch, View } from "react-native";
import { Banner, Button, Chip, Txt } from "../../design/kit";
import { usePalette, themedStyles } from "../../design/Theme";
import { space } from "../../design/tokens";
import { priceDisplayLabels, type PriceDisplay } from "./pricing";
import { readStorefrontOptions, type StorefrontOptions } from "./preferences";
import { rtlRow, Sheet } from "./controls";

export function StorefrontSettings({ current, save, close }: {
  current: StorefrontOptions;
  save: (value: StorefrontOptions) => Promise<void>;
  close: () => void;
}) {
  const color = usePalette();
  const styles = useStyles();
  const [draft, setDraft] = useState(current);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const saving = useRef(false);
  async function apply() {
    if (saving.current) return;
    saving.current = true;
    setBusy(true);
    setError("");
    try { await save(draft); }
    catch { setError("تعذّر حفظ التفضيلات على الجهاز. حاولي مجدداً."); }
    finally { saving.current = false; setBusy(false); }
  }
  return (
    <Sheet title="تفضيلات العرض" busy={busy} onClose={close}>
      <Txt kind="heading" accessibilityRole="header">صيغة السعر في الكتالوج</Txt>
      <View style={styles.options} accessibilityRole="radiogroup" accessibilityLabel="صيغة السعر في الكتالوج">
        {(["piece", "customer"] as PriceDisplay[]).map((mode) => (
          <Chip key={mode} title={priceDisplayLabels[mode]} active={draft.priceDisplay === mode} radio
            disabled={busy} onPress={() => setDraft({ ...draft, priceDisplay: mode })} />
        ))}
      </View>
      <Txt kind="heading" accessibilityRole="header">ترتيب حسابي</Txt>
      <View style={styles.options} accessibilityRole="radiogroup" accessibilityLabel="ترتيب حسابي">
        <Chip title="الملف أولاً" active={draft.accountLayout === "profile"} disabled={busy} radio
          onPress={() => setDraft({ ...draft, accountLayout: "profile" })} />
        <Chip title="الاختصارات أولاً" active={draft.accountLayout === "shortcuts"} disabled={busy} radio
          onPress={() => setDraft({ ...draft, accountLayout: "shortcuts" })} />
      </View>
      <View style={styles.switchRow}>
        <Txt style={styles.switchLabel}>تحريك الإعلانات تلقائياً</Txt>
        <Switch accessibilityLabel="تحريك الإعلانات تلقائياً" value={!draft.pausePromotions} disabled={busy}
          onValueChange={(enabled) => setDraft({ ...draft, pausePromotions: !enabled })}
          trackColor={{ true: color.brand, false: color.lineStrong }} />
      </View>
      {!!error && <Banner tone="danger" message={error} />}
      <Button title="اعتماد التفضيلات" loading={busy} onPress={() => void apply()} />
      <Button title="استعادة الافتراضي" variant="ghost" disabled={busy} onPress={() => setDraft(readStorefrontOptions())} />
    </Sheet>
  );
}

const useStyles = themedStyles((color) => StyleSheet.create({
  options: { ...rtlRow, flexWrap: "wrap", gap: space.sm },
  switchRow: { ...rtlRow, minHeight: 48, gap: space.md, borderTopWidth: 1, borderColor: color.line },
  switchLabel: { flex: 1 },
}));
